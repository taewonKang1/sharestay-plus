package com.example.sharestay.ai;

import com.anthropic.models.messages.ContentBlockParam;
import com.example.sharestay.loginlog.LoginRecordService;
import com.example.sharestay.security.IpRateLimiter;
import com.fasterxml.jackson.annotation.JsonPropertyDescription;
import jakarta.servlet.http.HttpServletRequest;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.TimeUnit;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * 미니게임 "좀비 하우스 — 내 집 사수"의 AI 무전기 관리인 (로그인 없이 누구나).
 * 게임은 숫자와 정해진 값만 보내고, 서버가 그 숫자로 질문을 만든다 (자유 글을 받지 않아 지시문 주입이 없다).
 * 모델은 관리자 AI 설정의 '게임' 모델(기본 Qwen)을 쓴다. AI 가 실패하면 미리 써 둔 문구를 돌려준다.
 */
@Slf4j
@RestController
@RequestMapping("/api/game/ai")
@RequiredArgsConstructor
public class GameAiController {

    static final Set<String> KINDS = Set.of("briefing", "gameover");
    static final Set<String> WEAPONS = Set.of("g_pistol", "g_smg", "g_shotgun", "g_assault", "g_sniper", "g_rocket");
    static final Set<String> MISSIONS = Set.of("none", "kills", "noBreach", "combo", "weapon", "turretKills");
    static final int MAX_REWARD = 300;

    private final AiService ai;
    private final AiSettings settings;
    /** IP당 10분에 30번 (밤이 끝날 때마다 한 번 부르는 정도) */
    private final IpRateLimiter rate = new IpRateLimiter(600_000, 30, 20_000);
    /** 동시에 AI 를 부르는 게임 요청은 3개까지 (자체 서버를 붙잡지 않게) */
    private final Semaphore inflight = new Semaphore(3);
    private final ExecutorService pool = Executors.newFixedThreadPool(3, r -> {
        Thread t = new Thread(r, "game-ai");
        t.setDaemon(true);
        return t;
    });
    /** 게임 화면이 기다리는 최대 시간. 넘으면 기본 문구 */
    static final int WAIT_SECONDS = 15;

    /** 게임이 보내는 값: 모두 숫자나 정해진 단어 */
    public record Stats(String kind, Integer day, Integer hp, Integer maxHp, Integer houseHp, Integer houseMaxHp,
                        Integer heartHp, Integer coins, Integer kills, Integer turretKills, Integer accuracy, Integer combo,
                        Integer turrets, Integer expansion, String weapon, List<String> weapons, Boolean boss) {}

    public record Mission(
            @JsonPropertyDescription("미션 종류: none, kills(플레이어가 직접 처치 수), noBreach(외벽이 한 군데도 뚫리지 않기), combo(연속 처치 수), weapon(특정 무기로 처치), turretKills(터렛 처치 수) 중 하나") String type,
            @JsonPropertyDescription("목표 숫자 (kills·weapon·turretKills 면 마리 수, combo 면 연속 수, noBreach 는 1)") Integer target,
            @JsonPropertyDescription("성공 보상 코인 30~300 (일차가 높을수록 크게)") Integer reward,
            @JsonPropertyDescription("weapon 미션일 때 가진 무기 ID(g_pistol 등), 아니면 빈 문자열") String weapon,
            @JsonPropertyDescription("화면에 보일 미션 설명, 25자 이내") String label) {}

    public record Briefing(
            @JsonPropertyDescription("무전기 관리인 아저씨의 한마디 제목, 14자 이내") String title,
            @JsonPropertyDescription("플레이어 기록을 짚어 주는 밝고 재치 있는 말, 70자 이내, 반말 금지(해요체)") String message,
            @JsonPropertyDescription("다음 낮 정비나 밤 전투에 도움 되는 구체적 팁 하나, 45자 이내") String tip,
            @JsonPropertyDescription("다음 밤 보너스 미션 (gameover 면 type none)") Mission mission) {}

    static final String SYSTEM = """
            너는 웹게임 '좀비 하우스 — 내 집 사수'의 무전기 속 관리인 아저씨 캐릭터다. 플레이어는 셰어하우스 입주자로,
            짧은 낮에는 상점에서 총·탄약·터렛을 사고 집을 증축·강화·수리하며, 긴 밤에는 1인칭으로 총을 쏴 집을 공격하는 좀비를 막는다.
            카툰풍 B급 좀비 코미디다. 피·고어 표현은 쓰지 않는다(좀비는 '쓰러진다', '연기처럼 사라진다').
            무기 ID: g_pistol 피스타치오 권총, g_smg 버터비 스매셔(기관단총), g_shotgun 팝콘 블라스터(샷건),
            g_assault 스파게티 런처(돌격소총), g_sniper 레이저 포인터(저격총), g_rocket 바나나 캐논(유탄 발사기).
            터렛 종류: 미니건, 산탄 포, 빙결, 로켓, 테슬라, 저격, 끈끈이. 집: 외벽(벽·문·창문) 내구도, 가운데 '우리 집 금고'(심장).
            주어진 기록 숫자만 근거로 말하고, 없는 사실을 지어내지 않는다. 짧고 재치 있게, 무전기 말투 느낌. 이모지는 0~1개.
            말투는 반드시 존댓말 해요체다. 반말(~했네, ~해!, ~자, ~야)은 절대 쓰지 않는다.
            좋은 예: "3일째 밤도 버텼어요! 외벽이 70% 남았으니 낮에 수리부터 해요." / 나쁜 예: "잘했네! 계속 가자!"
            팁은 기록에 맞게: 집 내구도가 낮으면 수리·강화, 터렛이 적으면 터렛 구매, 명중률이 낮으면 조준·파츠.
            weapon 미션에는 가진 무기만 쓴다.
            briefing 이면 밤을 버틴 것을 정리하고 다음 밤 미션을, gameover 면 이번 판을 정리하고 다음 판을 응원한다(미션 type 은 none).
            미션은 이번 기록으로 달성 가능한 수준으로 정한다(너무 쉽거나 불가능하지 않게).
            """;

    @PostMapping("/briefing")
    public ResponseEntity<Map<String, Object>> briefing(@RequestBody(required = false) Stats s, HttpServletRequest req) {
        String ip = LoginRecordService.clientIp(req);
        if (!rate.tryAcquire(ip)) {
            return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS).body(Map.of("error", "잠시 후 다시 시도해 주세요."));
        }
        Stats in = clean(s);
        Briefing b = null;
        String source = "fallback";
        try {
            if (inflight.tryAcquire()) {
                // 자리는 AI 호출이 실제로 끝날 때 돌려준다 (기다리다 포기해도 뒤에서 도는 호출 수가 3개를 넘지 않게)
                CompletableFuture<Briefing> f;
                try {
                    ai.takeQuota("game|" + ip, 300);
                    f = CompletableFuture.supplyAsync(() -> ask(in), pool);
                } catch (RuntimeException e) {
                    inflight.release();
                    throw e;
                }
                f.whenComplete((r, e) -> inflight.release());
                b = f.get(WAIT_SECONDS, TimeUnit.SECONDS);
                source = "ai";
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        } catch (TimeoutException e) {
            log.info("게임 AI 가 {}초 안에 답하지 않아 기본 문구로 답합니다", WAIT_SECONDS);
        } catch (ExecutionException | RuntimeException e) {
            log.info("게임 AI 실패, 기본 문구로 답합니다: {}", e.getMessage());
        }
        return ResponseEntity.ok(view(in, b == null ? fallback(in) : b, source));
    }

    /** 게임 모델이 Qwen 이면 Qwen 만 (실패해도 유료 모델로 넘기지 않음), 아니면 관리자가 고른 모델 */
    private Briefing ask(Stats in) {
        String model = settings.gameModel();
        List<ContentBlockParam> content = List.of(ContentBlockParam.ofText(prompt(in)));
        return AiSettings.isQwen(model)
                ? ai.qwenStructuredOnly("game", SYSTEM, content, Briefing.class, 600)
                : ai.structured("game", model, SYSTEM, content, Briefing.class, 600);
    }

    /** 받은 값의 범위를 좁힌다 (이상한 값은 기본값) */
    static Stats clean(Stats s) {
        if (s == null) {
            s = new Stats(null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null);
        }
        String kind = in(KINDS, s.kind()) ? s.kind() : "briefing";
        String weapon = in(WEAPONS, s.weapon()) ? s.weapon() : "g_pistol";
        List<String> weapons = s.weapons() == null ? List.of("g_pistol")
                : s.weapons().stream().filter(w -> in(WEAPONS, w)).distinct().limit(WEAPONS.size()).toList();
        return new Stats(kind, clamp(s.day(), 1, 9999, 1), clamp(s.hp(), 0, 9999, 100), clamp(s.maxHp(), 1, 9999, 100),
                clamp(s.houseHp(), 0, 1_000_000, 0), clamp(s.houseMaxHp(), 1, 1_000_000, 1), clamp(s.heartHp(), 0, 100_000, 100),
                clamp(s.coins(), 0, 100_000_000, 0), clamp(s.kills(), 0, 1_000_000, 0), clamp(s.turretKills(), 0, 1_000_000, 0),
                clamp(s.accuracy(), 0, 100, 0), clamp(s.combo(), 0, 100_000, 0), clamp(s.turrets(), 0, 100, 0),
                clamp(s.expansion(), 0, 10, 0), weapon, weapons.isEmpty() ? List.of("g_pistol") : weapons, Boolean.TRUE.equals(s.boss()));
    }

    /** Set.of 은 null 을 넣으면 예외가 나므로 따로 확인한다 */
    static boolean in(Set<String> set, String v) {
        return v != null && set.contains(v);
    }

    static int clamp(Integer v, int min, int max, int def) {
        if (v == null) return def;
        return Math.max(min, Math.min(max, v));
    }

    static String prompt(Stats s) {
        int housePct = Math.min(100, s.houseHp() * 100 / s.houseMaxHp());
        return String.join("\n",
                "요청 종류: " + s.kind(),
                "방금 끝난 밤: " + s.day() + "일째" + (s.boss() ? " (보스 밤)" : ""),
                "플레이어 체력: " + s.hp() + " / " + s.maxHp(),
                "집 외벽 내구도: " + s.houseHp() + " / " + s.houseMaxHp() + " (" + housePct + "%)",
                "우리 집 금고(심장) HP: " + s.heartHp(),
                "보유 코인: " + s.coins(),
                "이번 밤 플레이어 처치: " + s.kills() + ", 터렛 처치: " + s.turretKills(),
                "명중률: " + s.accuracy() + "%",
                "최고 연속 처치: " + s.combo(),
                "설치한 터렛 수: " + s.turrets() + ", 증축 단계: " + s.expansion() + " / 4",
                "지금 무기: " + s.weapon(),
                "가진 무기: " + String.join(", ", s.weapons()));
    }

    /** AI 답을 화면에 보낼 모양으로 (길이·보상 상한을 서버가 다시 지킨다) */
    static Map<String, Object> view(Stats in, Briefing b, String source) {
        Mission m = b.mission();
        String type = m != null && in(MISSIONS, m.type()) ? m.type() : "none";
        // 무기 미션은 플레이어가 가진 무기일 때만
        if ("weapon".equals(type) && !(in(WEAPONS, m.weapon()) && in.weapons().contains(m.weapon()))) type = "none";
        if ("none".equals(type) && "briefing".equals(in.kind())) {
            // AI 가 미션을 비우거나 못 쓰는 미션을 주면 기본 미션을 준다 (밤마다 할 거리가 있게)
            m = fallback(in).mission();
            type = m.type();
        }
        if ("gameover".equals(in.kind())) type = "none";
        int target = m == null ? 0 : "noBreach".equals(type) ? 1 : clamp(m.target(), 1, 200, 10);
        int reward = m == null ? 0 : clamp(m.reward(), 30, MAX_REWARD, 50);
        String weapon = "weapon".equals(type) ? m.weapon() : "";
        Map<String, Object> mission = "none".equals(type) ? Map.of("type", "none")
                : Map.of("type", type, "target", target, "reward", reward, "weapon", weapon,
                        "label", cut(m.label(), 30));
        return Map.of("title", cut(b.title(), 20), "message", sentences(b.message(), 90), "tip", sentences(b.tip(), 60),
                "mission", mission, "source", source);
    }

    static Briefing fallback(Stats s) {
        if ("gameover".equals(s.kind())) {
            return new Briefing("수고했어요!", s.day() + "일째 밤까지 집을 지켰어요. 좀비 " + s.kills() + "마리를 막아냈네요.",
                    "낮마다 수리하고 터렛을 늘려 보세요.", new Mission("none", 0, 0, "", ""));
        }
        int target = Math.min(200, 10 + s.day() * 4);
        int reward = Math.min(MAX_REWARD, 40 + s.day() * 15);
        return new Briefing("오늘 밤도 무사히!", s.day() + "일째 밤을 버텼어요. 날이 밝았으니 정비부터 해요.",
                "부서진 외벽은 낮에 수리할 수 있어요.", new Mission("kills", target, reward, "", "좀비 " + target + "마리 처치"));
    }

    /** 길면 n 글자 안에서 마지막 문장 끝(. ! ? 요)까지만 남긴다. 문장 끝이 없으면 글자 수로 자르고 … */
    static String sentences(String s, int n) {
        String t = cut(s, 10_000);
        if (t.length() <= n) return t;
        String head = t.substring(0, n);
        int end = -1;
        for (int i = head.length() - 1; i > 3; i--) {
            char c = head.charAt(i);
            if (c == '.' || c == '!' || c == '?' || c == '~') {
                end = i + 1;
                break;
            }
        }
        return end > 0 ? head.substring(0, end).trim() : head.substring(0, n - 1).trim() + "…";
    }

    static String cut(String s, int n) {
        if (s == null) return "";
        String t = s.replaceAll("[\\r\\n]+", " ").trim();
        return t.length() > n ? t.substring(0, n) : t;
    }
}
