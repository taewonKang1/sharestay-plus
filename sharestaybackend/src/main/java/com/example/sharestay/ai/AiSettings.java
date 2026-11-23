package com.example.sharestay.ai;

import com.example.sharestay.adminsettings.AppSetting;
import com.example.sharestay.adminsettings.AppSettingRepository;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 관리자 화면에서 바꾸는 AI 설정: 모델과 하루 비용 상한.
 * 값은 app_settings 에 저장하고, 없으면 기본값(Haiku 5.5, 환경변수 AI_DAILY_CAP_USD 또는 $5)을 쓴다.
 */
@Service
public class AiSettings {

    static final String MODEL_KEY = "ai_model";
    static final String CAP_KEY = "ai_daily_cap_usd";
    static final String GENERAL_MODEL_KEY = "ai_general_model";
    static final String ADMIN_MODEL_KEY = "ai_admin_model";
    static final String AUTO_ANSWER_KEY = "ai_auto_answer";
    static final String GAME_MODEL_KEY = "ai_game_model";
    /** 고객 문의 AI 자동 답변: OFF(끔), DRAFT(초안만 자동), SEND(자동 발송) */
    public static final List<String> AUTO_ANSWER_MODES = List.of("OFF", "DRAFT", "SEND");
    public static final String DEFAULT_MODEL = "claude-haiku-5-5";

    /** 고를 수 있는 모델과 정가 (100만 토큰당, 백만분의 1달러 단위) */
    public record ModelInfo(String id, String label, String note, long inputMicrosPerMTok, long outputMicrosPerMTok) {}

    /** 자체 서버 Qwen (토큰 비용 없음). 글자 대화·방 검색·형식 답변만 하고, 사진·파일·웹 검색·코드는 Claude 가 대신 맡는다 */
    public static final String QWEN_MODEL = "qwen3.8-27b";

    public static boolean isQwen(String model) {
        return QWEN_MODEL.equals(model);
    }

    public static final List<ModelInfo> MODELS = List.of(
            new ModelInfo(QWEN_MODEL, "Qwen3.8 27B (자체 서버)", "비용 없음 · 사진·파일·웹 검색이 필요하면 Claude Haiku로 자동 전환", 0, 0),
            new ModelInfo("claude-haiku-5-5", "Claude Haiku 5.5", "가장 싸고 빠름 · 기본", 100_000, 500_000),
            new ModelInfo("claude-sonnet-5-5", "Claude Sonnet 5.5", "답변 품질↑ · Haiku의 약 20배 비용", 2_000_000, 10_000_000),
            new ModelInfo("claude-opus-5-5", "Claude Opus 5.5", "가장 똑똑함 · Haiku의 약 40배 비용", 4_000_000, 20_000_000));

    private final AppSettingRepository settings;
    private volatile String model;
    private volatile Long capMicros;
    private volatile String generalModel;
    private volatile String adminModel;
    private volatile String autoAnswer;
    private volatile String gameModel;

    public AiSettings(AppSettingRepository settings) {
        this.settings = settings;
    }

    public static ModelInfo info(String id) {
        return MODELS.stream().filter(m -> m.id().equals(id)).findFirst()
                .orElse(MODELS.stream().filter(m -> m.id().equals(DEFAULT_MODEL)).findFirst().orElseThrow());
    }

    public String model() {
        if (model == null) {
            String v = settings.findById(MODEL_KEY).map(AppSetting::getValue).orElse(null);
            model = v != null && MODELS.stream().anyMatch(m -> m.id().equals(v)) ? v : DEFAULT_MODEL;
        }
        return model;
    }

    /** 회원용 범용 AI 비서 모델 (사이트 도우미와 따로 정한다) */
    public String generalModel() {
        if (generalModel == null) {
            String v = settings.findById(GENERAL_MODEL_KEY).map(AppSetting::getValue).orElse(null);
            generalModel = v != null && MODELS.stream().anyMatch(m -> m.id().equals(v)) ? v : DEFAULT_MODEL;
        }
        return generalModel;
    }

    /** 운영진이 쓰는 AI 비서 모델 (첨부·도구·스킬) */
    public String adminModel() {
        if (adminModel == null) {
            String v = settings.findById(ADMIN_MODEL_KEY).map(AppSetting::getValue).orElse(null);
            adminModel = v != null && MODELS.stream().anyMatch(m -> m.id().equals(v)) ? v : DEFAULT_MODEL;
        }
        return adminModel;
    }

    /** 미니게임(먼지 대소동) 안의 AI 기능 모델. 기본은 비용 없는 자체 서버 Qwen */
    public String gameModel() {
        if (gameModel == null) {
            String v = settings.findById(GAME_MODEL_KEY).map(AppSetting::getValue).orElse(null);
            gameModel = v != null && MODELS.stream().anyMatch(m -> m.id().equals(v)) ? v : QWEN_MODEL;
        }
        return gameModel;
    }

    public String autoAnswer() {
        if (autoAnswer == null) {
            String v = settings.findById(AUTO_ANSWER_KEY).map(AppSetting::getValue).orElse("OFF");
            autoAnswer = AUTO_ANSWER_MODES.contains(v) ? v : "OFF";
        }
        return autoAnswer;
    }

    @Transactional
    public void setAutoAnswer(String mode, String by) {
        String m = mode == null ? "" : mode.trim().toUpperCase();
        if (!AUTO_ANSWER_MODES.contains(m)) throw new IllegalArgumentException("자동 답변 설정은 OFF, DRAFT, SEND 중 하나예요.");
        save(AUTO_ANSWER_KEY, m, by);
        autoAnswer = m;
    }

    public long dailyCapMicros() {
        if (capMicros == null) {
            String v = settings.findById(CAP_KEY).map(AppSetting::getValue).orElse(null);
            if (v == null) v = System.getenv("AI_DAILY_CAP_USD");
            long c = 5_000_000;
            try {
                if (v != null && !v.isBlank()) c = Math.round(Math.max(0, Double.parseDouble(v.trim())) * 1_000_000);
            } catch (NumberFormatException ignored) {
                // 잘못된 값이면 기본 $5
            }
            capMicros = c;
        }
        return capMicros;
    }

    @Transactional
    public void update(String newModel, String newGeneralModel, String newAdminModel, Double capUsd, String by) {
        update(newModel, newGeneralModel, newAdminModel, null, capUsd, by);
    }

    @Transactional
    public void update(String newModel, String newGeneralModel, String newAdminModel, String newGameModel, Double capUsd, String by) {
        if (newGameModel != null) {
            if (MODELS.stream().noneMatch(m -> m.id().equals(newGameModel))) throw new IllegalArgumentException("고를 수 없는 모델입니다.");
            save(GAME_MODEL_KEY, newGameModel, by);
            gameModel = newGameModel;
        }
        if (newAdminModel != null) {
            if (MODELS.stream().noneMatch(m -> m.id().equals(newAdminModel))) throw new IllegalArgumentException("고를 수 없는 모델입니다.");
            save(ADMIN_MODEL_KEY, newAdminModel, by);
            adminModel = newAdminModel;
        }
        if (newGeneralModel != null) {
            if (MODELS.stream().noneMatch(m -> m.id().equals(newGeneralModel))) throw new IllegalArgumentException("고를 수 없는 모델입니다.");
            save(GENERAL_MODEL_KEY, newGeneralModel, by);
            generalModel = newGeneralModel;
        }
        if (newModel != null) {
            if (MODELS.stream().noneMatch(m -> m.id().equals(newModel))) throw new IllegalArgumentException("고를 수 없는 모델입니다.");
            save(MODEL_KEY, newModel, by);
            model = newModel;
        }
        if (capUsd != null) {
            if (capUsd.isNaN() || capUsd < 0.1 || capUsd > 100) throw new IllegalArgumentException("하루 한도는 $0.1 ~ $100 사이로 정해 주세요.");
            double rounded = Math.round(capUsd * 100) / 100.0;
            save(CAP_KEY, String.valueOf(rounded), by);
            capMicros = Math.round(rounded * 1_000_000);
        }
    }

    private void save(String key, String value, String by) {
        AppSetting s = settings.findById(key).orElseGet(() -> new AppSetting(key));
        s.update(value, by);
        settings.save(s);
    }

    public Map<String, Object> view() {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("model", model());
        m.put("generalModel", generalModel());
        m.put("adminModel", adminModel());
        m.put("gameModel", gameModel());
        m.put("models", MODELS.stream().map(i -> Map.of("id", i.id(), "label", i.label(), "note", i.note(),
                "inputUsdPerMTok", i.inputMicrosPerMTok() / 1e6, "outputUsdPerMTok", i.outputMicrosPerMTok() / 1e6)).toList());
        m.put("capUsd", dailyCapMicros() / 1e6);
        m.put("autoAnswer", autoAnswer());
        m.put("lastChangedBy", settings.findById(MODEL_KEY).map(AppSetting::getUpdatedBy)
                .or(() -> settings.findById(CAP_KEY).map(AppSetting::getUpdatedBy)).orElse(null));
        return m;
    }
}
