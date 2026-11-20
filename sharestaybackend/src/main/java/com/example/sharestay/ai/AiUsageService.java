package com.example.sharestay.ai;

import com.example.sharestay.loginlog.LoginRecordService;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * AI 사용량 기록과 하루 비용 상한.
 * 비용은 응답의 토큰 수 × Claude Haiku 5.5 정가(입력 $0.10, 출력 $0.50 / 100만 토큰)로 추정한다.
 * 한국 시간 하루 합계가 상한(기본 $5, 환경변수 AI_DAILY_CAP_USD)에 닿으면 그날 자정까지 AI를 멈춘다.
 */
@Service
public class AiUsageService {

    private final AiUsageRepository repository;
    private final AiSettings settings;
    /** 호출한 쪽 트랜잭션(읽기 전용일 수 있음)과 상관없이 사용량은 따로 바로 저장한다 */
    private final TransactionTemplate tx;

    public AiUsageService(AiUsageRepository repository, AiSettings settings, PlatformTransactionManager tm) {
        this.repository = repository;
        this.settings = settings;
        this.tx = new TransactionTemplate(tm);
        this.tx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    }
    /** 오늘 합계(백만분의 1달러) 캐시: day → micros */
    private final Map<String, Long> todayCache = new ConcurrentHashMap<>();

    public static String today() {
        return LoginRecordService.now().toLocalDate().toString();
    }

    public long dailyCapMicros() {
        return settings.dailyCapMicros();
    }

    public long todayMicros() {
        String day = today();
        return todayCache.computeIfAbsent(day, d -> repository.findByDay(d).stream().mapToLong(AiUsage::getCostMicros).sum());
    }

    public boolean overCap() {
        return todayMicros() >= dailyCapMicros();
    }

    /** 호출 전에 확인 */
    public void ensureUnderCap() {
        if (overCap()) throw new IllegalArgumentException("오늘 AI 사용 한도에 도달해 AI를 잠시 멈췄어요. 내일 다시 이용해 주세요.");
    }

    /** 호출 뒤 기록 */
    public synchronized void record(String feature, String model, long input, long output) {
        String day = today();
        AiSettings.ModelInfo price = AiSettings.info(model);
        long cost = (input * price.inputMicrosPerMTok() + output * price.outputMicrosPerMTok() + 999_999) / 1_000_000;
        tx.executeWithoutResult(status -> {
            AiUsage u = repository.findByDayAndFeature(day, feature).orElseGet(() -> {
                AiUsage n = new AiUsage();
                n.setDay(day);
                n.setFeature(feature);
                return n;
            });
            u.setCalls(u.getCalls() + 1);
            u.setInputTokens(u.getInputTokens() + input);
            u.setOutputTokens(u.getOutputTokens() + output);
            u.setCostMicros(u.getCostMicros() + cost);
            u.setUpdatedAt(LoginRecordService.now());
            repository.save(u);
        });
        todayCache.keySet().removeIf(k -> !k.equals(day));
        todayCache.merge(day, cost, Long::sum);
    }

    /** 관리자 화면용 요약 */
    public Map<String, Object> summary() {
        String day = today();
        List<AiUsage> rows = repository.findByDay(day);
        Map<String, Object> out = new LinkedHashMap<>();
        long cost = rows.stream().mapToLong(AiUsage::getCostMicros).sum();
        todayCache.put(day, cost);
        out.put("day", day);
        out.put("capUsd", dailyCapMicros() / 1e6);
        out.put("todayUsd", cost / 1e6);
        out.put("paused", cost >= dailyCapMicros());
        out.put("calls", rows.stream().mapToLong(AiUsage::getCalls).sum());
        out.put("inputTokens", rows.stream().mapToLong(AiUsage::getInputTokens).sum());
        out.put("outputTokens", rows.stream().mapToLong(AiUsage::getOutputTokens).sum());
        out.put("byFeature", rows.stream().map(r -> Map.of(
                "feature", r.getFeature(), "calls", r.getCalls(), "usd", r.getCostMicros() / 1e6,
                "inputTokens", r.getInputTokens(), "outputTokens", r.getOutputTokens())).toList());
        // 최근 30일 날짜별 합계
        String from = LoginRecordService.now().toLocalDate().minusDays(29).toString();
        Map<String, long[]> byDay = new TreeMap<>();
        for (AiUsage r : repository.findByDayGreaterThanEqualOrderByDayAsc(from)) {
            long[] a = byDay.computeIfAbsent(r.getDay(), k -> new long[2]);
            a[0] += r.getCalls();
            a[1] += r.getCostMicros();
        }
        out.put("days", byDay.entrySet().stream().map(e -> Map.of("day", e.getKey(), "calls", e.getValue()[0], "usd", e.getValue()[1] / 1e6)).toList());
        String month = day.substring(0, 7);
        out.put("monthUsd", byDay.entrySet().stream().filter(e -> e.getKey().startsWith(month)).mapToLong(e -> e.getValue()[1]).sum() / 1e6);
        return out;
    }
}
