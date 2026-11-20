package com.example.sharestay.ai;

import com.anthropic.client.AnthropicClient;
import com.anthropic.client.okhttp.AnthropicOkHttpClient;
import com.anthropic.errors.AnthropicServiceException;
import com.anthropic.errors.RateLimitException;
import com.anthropic.models.messages.ContentBlockParam;
import com.anthropic.models.messages.Message;
import com.anthropic.models.messages.MessageCreateParams;
import com.anthropic.models.messages.MessageParam;
import com.anthropic.models.messages.OutputConfig;
import com.anthropic.models.messages.StopReason;
import com.anthropic.models.messages.StructuredMessageCreateParams;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.Collectors;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

/**
 * Claude API 호출 (Haiku 5.5). 키는 환경변수 ANTHROPIC_API_KEY 로만 받는다.
 * 키가 없으면 enabled() 가 false 이고 화면의 AI 기능은 숨겨진다.
 */
@Slf4j
@Service
public class AiService {

    public static final String MODEL = "claude-haiku-5-5";

    private final AnthropicClient client;
    /** "날짜|키" → 오늘 사용 횟수 */
    private final Map<String, Integer> usage = new ConcurrentHashMap<>();

    public AiService() {
        String key = System.getenv("ANTHROPIC_API_KEY");
        String baseUrl = System.getenv("ANTHROPIC_BASE_URL"); // 보통 비워 둔다 (로컬 시험용)
        if (key == null || key.isBlank()) {
            this.client = null;
        } else {
            var b = AnthropicOkHttpClient.builder().apiKey(key.trim());
            if (baseUrl != null && !baseUrl.isBlank()) b.baseUrl(baseUrl.trim());
            this.client = b.build();
        }
        log.info("AI 기능 {}", client == null ? "꺼짐 (ANTHROPIC_API_KEY 없음)" : "켜짐 (" + MODEL + ")");
    }

    public boolean enabled() {
        return client != null;
    }

    private AnthropicClient client() {
        if (client == null) throw new IllegalArgumentException("AI 기능이 아직 준비되지 않았어요.");
        return client;
    }

    /** 하루 사용 횟수 제한 (서버 한 대 기준, 자정에 초기화) */
    public void takeQuota(String key, int perDay) {
        String today = LocalDate.now().toString();
        if (usage.size() > 20000) usage.keySet().removeIf(k -> !k.startsWith(today));
        int used = usage.merge(today + "|" + key, 1, Integer::sum);
        if (used > perDay) throw new IllegalArgumentException("오늘 쓸 수 있는 AI 횟수(" + perDay + "회)를 다 썼어요. 내일 다시 이용해 주세요.");
    }

    /** 일반 대화 답변 (짧고 빠르게) */
    public String chat(String system, List<MessageParam> messages, long maxTokens) {
        MessageCreateParams params = MessageCreateParams.builder()
                .model(MODEL)
                .maxTokens(maxTokens)
                .system(system)
                .messages(messages)
                .outputConfig(OutputConfig.builder().effort(OutputConfig.Effort.LOW).build())
                .build();
        Message res = call(() -> client().messages().create(params));
        if (res.stopReason().isPresent() && res.stopReason().get().equals(StopReason.REFUSAL)) {
            return "죄송해요, 이 질문에는 답할 수 없어요. 궁금한 점을 다르게 물어봐 주세요.";
        }
        return res.content().stream().flatMap(b -> b.text().stream()).map(t -> t.text())
                .collect(Collectors.joining("\n")).trim();
    }

    /** 정해진 형식(JSON)으로 받는 호출 */
    public <T> T structured(String system, List<ContentBlockParam> content, Class<T> type, long maxTokens) {
        StructuredMessageCreateParams<T> params = MessageCreateParams.builder()
                .model(MODEL)
                .maxTokens(maxTokens)
                .system(system)
                .addUserMessageOfContentBlockParams(content)
                .outputConfig(type)
                .build();
        var res = call(() -> client().messages().create(params));
        if (res.stopReason().isPresent() && res.stopReason().get().equals(StopReason.REFUSAL)) {
            throw new IllegalArgumentException("AI가 이 요청은 처리하지 않았어요.");
        }
        return res.content().stream().flatMap(b -> b.text().stream()).map(t -> t.text()).findFirst()
                .orElseThrow(() -> new IllegalArgumentException("AI 답변을 받지 못했어요. 다시 시도해 주세요."));
    }

    private <R> R call(java.util.function.Supplier<R> fn) {
        try {
            return fn.get();
        } catch (RateLimitException e) {
            throw new IllegalArgumentException("AI 사용자가 많아요. 잠시 후 다시 시도해 주세요.");
        } catch (AnthropicServiceException e) {
            log.warn("AI 호출 실패: {} {}", e.statusCode(), e.getMessage());
            throw new IllegalArgumentException("AI가 지금 답하지 못했어요. 잠시 후 다시 시도해 주세요.");
        } catch (IllegalArgumentException e) {
            throw e;
        } catch (RuntimeException e) {
            log.warn("AI 호출 오류: {}", e.toString());
            throw new IllegalArgumentException("AI가 지금 답하지 못했어요. 잠시 후 다시 시도해 주세요.");
        }
    }
}
