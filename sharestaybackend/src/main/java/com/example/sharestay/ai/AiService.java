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
 * Claude API 호출. 모델은 관리자 화면에서 고른다(기본 Haiku 5.5). 키는 환경변수 ANTHROPIC_API_KEY 로만 받는다.
 * 키가 없으면 enabled() 가 false 이고 화면의 AI 기능은 숨겨진다.
 */
@Slf4j
@Service
public class AiService {

    private final AnthropicClient client;
    private final AiUsageService usageService;
    private final AiSettings settings;
    private final QwenClient qwen;
    /** "날짜|키" → 오늘 사용 횟수 */
    private final Map<String, Integer> usage = new ConcurrentHashMap<>();

    public AiService(AiUsageService usageService, AiSettings settings, QwenClient qwen) {
        this.usageService = usageService;
        this.settings = settings;
        this.qwen = qwen;
        String key = System.getenv("ANTHROPIC_API_KEY");
        String baseUrl = System.getenv("ANTHROPIC_BASE_URL"); // 보통 비워 둔다 (로컬 시험용)
        if (key == null || key.isBlank()) {
            this.client = null;
        } else {
            var b = AnthropicOkHttpClient.builder().apiKey(key.trim());
            if (baseUrl != null && !baseUrl.isBlank()) b.baseUrl(baseUrl.trim());
            this.client = b.build();
        }
        log.info("AI 기능 {}", client == null ? "꺼짐 (ANTHROPIC_API_KEY 없음)" : "켜짐");
    }

    /** 쓸 수 있는 모델이 있고 오늘 비용 상한 전이면 true */
    public boolean enabled() {
        return (client != null || qwen.configured()) && !usageService.overCap();
    }

    public boolean keyConfigured() {
        return client != null || qwen.configured();
    }

    /** 이 모델을 Qwen 으로 보낼지. Qwen 이 설정 안 됐으면 Claude 로 */
    boolean useQwen(String model) {
        return AiSettings.isQwen(model) && qwen.configured();
    }

    /** Qwen 을 고를 수 없거나 실패했을 때 대신 쓸 Claude 모델 */
    private String claudeFor(String model) {
        if (!AiSettings.isQwen(model)) return model;
        if (client == null) throw new IllegalArgumentException("AI가 지금 답하지 못했어요. 잠시 후 다시 시도해 주세요.");
        return AiSettings.DEFAULT_MODEL;
    }

    AnthropicClient client() {
        if (client == null) throw new IllegalArgumentException("AI 기능이 아직 준비되지 않았어요.");
        return client;
    }

    /** 하루 사용 횟수 제한 (서버 한 대 기준, 자정에 초기화) */
    public void takeQuota(String key, int perDay) {
        String today = LocalDate.now().toString();
        if (usage.size() > 20000) usage.keySet().removeIf(k -> !k.startsWith(today));
        // 하루 안에 키가 너무 많아지면(가짜 주소 대량 요청) 새 키는 받지 않는다 — 메모리 보호
        if (usage.size() > 100000 && !usage.containsKey(today + "|" + key)) throw new IllegalArgumentException("지금은 AI 요청이 많아요. 잠시 뒤에 다시 이용해 주세요.");
        int used = usage.merge(today + "|" + key, 1, Integer::sum);
        if (used > perDay) throw new IllegalArgumentException("오늘 쓸 수 있는 AI 횟수(" + perDay + "회)를 다 썼어요. 내일 다시 이용해 주세요.");
    }

    /** 답변과 함께 실제 모델·토큰·비용 */
    public record Result(String text, String requestedModel, String model, long inputTokens, long outputTokens, long costMicros,
                         String stopReason) {}

    /** 일반 대화 답변 (짧고 빠르게) */
    public String chat(String feature, String system, List<MessageParam> messages, long maxTokens) {
        return chatResult(feature, system, messages, maxTokens, null, OutputConfig.Effort.LOW).text();
    }

    /**
     * 대화 호출. modelOverride 가 null 이면 관리자 설정 모델, effort 가 null 이면 모델 기본값.
     */
    public Result chatResult(String feature, String system, List<MessageParam> messages, long maxTokens,
                             String modelOverride, OutputConfig.Effort effort) {
        String model = modelOverride != null ? modelOverride : settings.model();
        if (useQwen(model) && QwenClient.textOnly(messages)) {
            try {
                return qwenChat(feature, system, messages, maxTokens, List.of(), null);
            } catch (RuntimeException e) {
                log.warn("Qwen 실패, Claude 로 대신 답합니다: {}", e.getMessage());
            }
        }
        model = claudeFor(model);
        MessageCreateParams.Builder b = MessageCreateParams.builder()
                .model(model)
                .maxTokens(Math.max(maxTokens, 4000L))
                .system(system)
                .messages(messages);
        if (effort != null) b.outputConfig(OutputConfig.builder().effort(effort).build());
        MessageCreateParams params = b.build();
        Message res = call(() -> client().messages().create(params));
        String actual = res.model().asString();
        long cost = usageService.record(feature, actual, res.usage().inputTokens(), res.usage().outputTokens());
        String stop = res.stopReason().map(Object::toString).orElse(null);
        String text = res.content().stream().flatMap(x -> x.text().stream()).map(t -> t.text())
                .collect(Collectors.joining("\n")).trim();
        if (res.stopReason().isPresent() && res.stopReason().get().equals(StopReason.REFUSAL)) {
            text = "죄송해요, 이 질문에는 답할 수 없어요. 궁금한 점을 다르게 물어봐 주세요.";
        } else if (res.stopReason().isPresent() && res.stopReason().get().equals(StopReason.MAX_TOKENS)) {
            text = text + "\n\n(답변이 길어 여기서 끊겼어요. \"계속\"이라고 보내면 이어서 써요.)";
        }
        return new Result(text, model, actual, res.usage().inputTokens(), res.usage().outputTokens(), cost, stop);
    }

    /**
     * 도구를 쓸 수 있는 대화 (예: 방 검색). 모델이 도구를 부르면 서버에서 실행해 결과를 돌려주고, 답이 나올 때까지 최대 5번 반복한다.
     * 매 호출의 토큰·비용을 모두 기록하고 합계를 돌려준다.
     */
    public Result chatWithTools(String feature, String system, List<MessageParam> messages, long maxTokens,
                                String modelOverride, OutputConfig.Effort effort,
                                List<com.anthropic.models.messages.Tool> tools,
                                java.util.function.BiFunction<String, Map<String, Object>, Object> runTool) {
        String model = modelOverride != null ? modelOverride : settings.model();
        if (useQwen(model) && QwenClient.textOnly(messages)) {
            try {
                return qwenChat(feature, system, messages, maxTokens, tools, runTool);
            } catch (RuntimeException e) {
                log.warn("Qwen 실패, Claude 로 대신 답합니다: {}", e.getMessage());
            }
        }
        model = claudeFor(model);
        List<MessageParam> convo = new java.util.ArrayList<>(messages);
        long in = 0, out = 0, cost = 0;
        String actual = model;
        com.fasterxml.jackson.databind.ObjectMapper json = new com.fasterxml.jackson.databind.ObjectMapper();
        for (int round = 0; round < 5; round++) {
            MessageCreateParams.Builder b = MessageCreateParams.builder()
                    .model(model)
                    .maxTokens(Math.max(maxTokens, 4000L))
                    .system(system)
                    .messages(convo);
            tools.forEach(b::addTool);
            if (effort != null) b.outputConfig(OutputConfig.builder().effort(effort).build());
            MessageCreateParams params = b.build();
            Message res = call(() -> client().messages().create(params));
            actual = res.model().asString();
            in += res.usage().inputTokens();
            out += res.usage().outputTokens();
            cost += usageService.record(feature, actual, res.usage().inputTokens(), res.usage().outputTokens());
            String stop = res.stopReason().map(Object::toString).orElse(null);
            boolean toolUse = res.stopReason().isPresent() && res.stopReason().get().equals(StopReason.TOOL_USE);
            if (!toolUse) {
                String text = res.content().stream().flatMap(x -> x.text().stream()).map(t -> t.text())
                        .collect(Collectors.joining("\n")).trim();
                if (res.stopReason().isPresent() && res.stopReason().get().equals(StopReason.REFUSAL)) {
                    text = "죄송해요, 이 질문에는 답할 수 없어요. 궁금한 점을 다르게 물어봐 주세요.";
                } else if (res.stopReason().isPresent() && res.stopReason().get().equals(StopReason.MAX_TOKENS)) {
                    text = text + "\n\n(답변이 길어 여기서 끊겼어요. \"계속\"이라고 보내면 이어서 써요.)";
                }
                return new Result(text, model, actual, in, out, cost, stop);
            }
            // 도구 실행: 모든 tool_use 결과를 한 메시지로 돌려준다
            convo.add(res.toParam());
            List<ContentBlockParam> results = new java.util.ArrayList<>();
            for (var block : res.content()) {
                if (block.toolUse().isEmpty()) continue;
                var tu = block.toolUse().get();
                String body;
                boolean error = false;
                try {
                    Map<String, Object> input = tu._input().convert(new com.fasterxml.jackson.core.type.TypeReference<Map<String, Object>>() {});
                    body = json.writeValueAsString(runTool.apply(tu.name(), input == null ? Map.of() : input));
                } catch (HandOffToClaude e) {
                    throw e;
                } catch (Exception e) {
                    body = "도구 실행 실패: " + e.getMessage();
                    error = true;
                }
                results.add(ContentBlockParam.ofToolResult(com.anthropic.models.messages.ToolResultBlockParam.builder()
                        .toolUseId(tu.id()).content(body).isError(error).build()));
            }
            convo.add(MessageParam.ofUserOfContentBlockParams(results));
        }
        return new Result("검색을 여러 번 했지만 답을 정리하지 못했어요. 조건을 조금 바꿔 다시 물어봐 주세요.", model, actual, in, out, cost, "tool_loop_limit");
    }

    /** 정해진 형식(JSON)으로 받는 호출 */
    public <T> T structured(String feature, String system, List<ContentBlockParam> content, Class<T> type, long maxTokens) {
        return structured(feature, settings.model(), system, content, type, maxTokens);
    }

    /** Qwen 으로만 정해진 형식 답변을 받는다 (실패하면 예외. 공개 기능이 유료 모델로 넘어가지 않게) */
    public <T> T qwenStructuredOnly(String feature, String system, List<ContentBlockParam> content, Class<T> type, long maxTokens) {
        if (!qwen.configured()) throw new IllegalStateException("Qwen 이 설정되지 않았어요.");
        return qwenStructured(feature, system, content, type, maxTokens);
    }

    /** 기능마다 정한 모델로 정해진 형식 답변을 받는다 (Qwen 이면 먼저 Qwen, 실패하면 Claude Haiku) */
    public <T> T structured(String feature, String model, String system, List<ContentBlockParam> content, Class<T> type, long maxTokens) {
        if (useQwen(model) && QwenClient.textOnlyBlocks(content)) {
            try {
                return qwenStructured(feature, system, content, type, maxTokens);
            } catch (RuntimeException e) {
                log.warn("Qwen 형식 답변 실패, Claude 로 대신 합니다: {}", e.getMessage());
            }
        }
        model = claudeFor(model);
        StructuredMessageCreateParams<T> params = MessageCreateParams.builder()
                .model(model)
                .maxTokens(Math.max(maxTokens, 8000L))
                .system(system)
                .addUserMessageOfContentBlockParams(content)
                .outputConfig(type)
                .build();
        var res = call(() -> client().messages().create(params));
        usageService.record(feature, res.model().asString(), res.usage().inputTokens(), res.usage().outputTokens());
        if (res.stopReason().isPresent() && res.stopReason().get().equals(StopReason.REFUSAL)) {
            throw new IllegalArgumentException("AI가 이 요청은 처리하지 않았어요.");
        }
        if (res.stopReason().isPresent() && res.stopReason().get().equals(StopReason.MAX_TOKENS)) {
            throw new IllegalArgumentException("AI 답변이 너무 길어 끊겼어요. 다시 시도해 주세요.");
        }
        return res.content().stream().flatMap(b -> b.text().stream()).map(t -> t.text()).findFirst()
                .orElseThrow(() -> new IllegalArgumentException("AI 답변을 받지 못했어요. 다시 시도해 주세요."));
    }

    // ---------------- Qwen (자체 서버, OpenAI 호환) ----------------

    /** Qwen 이 직접 못 하는 일이라 Claude 에게 넘긴다는 신호 */
    static class HandOffToClaude extends RuntimeException {
        HandOffToClaude(String reason) {
            super(reason);
        }
    }

    /** Qwen 으로만 답한다 (실패하면 예외, 대신 답하기는 부르는 쪽이 정한다) */
    Result qwenOnly(String feature, String system, List<MessageParam> messages, long maxTokens,
                    List<com.anthropic.models.messages.Tool> tools,
                    java.util.function.BiFunction<String, Map<String, Object>, Object> runTool) {
        return qwenChat(feature, system, messages, maxTokens, tools, runTool);
    }

    private Result qwenChat(String feature, String system, List<MessageParam> messages, long maxTokens,
                            List<com.anthropic.models.messages.Tool> tools,
                            java.util.function.BiFunction<String, Map<String, Object>, Object> runTool) {
        String model = AiSettings.QWEN_MODEL;
        var json = qwen.json();
        var convo = qwen.toMessages(system, messages);
        var toolDefs = tools == null || tools.isEmpty() || runTool == null ? null : qwen.toTools(tools);
        long in = 0, out = 0;
        for (int round = 0; round < 5; round++) {
            QwenClient.Reply r = qwen.complete(convo, toolDefs, null, Math.max(maxTokens, 2000L));
            in += r.inputTokens();
            out += r.outputTokens();
            usageService.record(feature, model, r.inputTokens(), r.outputTokens());
            if (!r.wantsTools()) {
                String text = r.text();
                if (text.isEmpty()) throw new IllegalStateException("Qwen 빈 답변");
                if ("length".equals(r.finishReason())) {
                    text = text + "\n\n(답변이 길어 여기서 끊겼어요. \"계속\"이라고 보내면 이어서 써요.)";
                }
                return new Result(text, model, model, in, out, 0, r.finishReason());
            }
            // 도구 실행 후 결과를 돌려준다
            var assistant = convo.addObject().put("role", "assistant");
            assistant.put("content", r.message().path("content").asText(""));
            assistant.set("tool_calls", r.message().path("tool_calls"));
            for (var call : r.message().path("tool_calls")) {
                String name = call.path("function").path("name").asText();
                String body;
                try {
                    String args = call.path("function").path("arguments").asText("{}");
                    Map<String, Object> input = args.isBlank() ? Map.of()
                            : json.readValue(args, new com.fasterxml.jackson.core.type.TypeReference<Map<String, Object>>() {});
                    body = json.writeValueAsString(runTool.apply(name, input == null ? Map.of() : input));
                } catch (HandOffToClaude e) {
                    throw e;
                } catch (Exception e) {
                    body = "도구 실행 실패: " + e.getMessage();
                }
                convo.addObject().put("role", "tool").put("tool_call_id", call.path("id").asText()).put("content", body);
            }
        }
        return new Result("검색을 여러 번 했지만 답을 정리하지 못했어요. 조건을 조금 바꿔 다시 물어봐 주세요.", model, model, in, out, 0, "tool_loop_limit");
    }

    private <T> T qwenStructured(String feature, String system, List<ContentBlockParam> content, Class<T> type, long maxTokens) {
        QwenClient.Reply r = qwen.complete(qwen.userMessage(system, content), null, qwen.jsonSchemaFormat(type), Math.max(maxTokens, 4000L));
        usageService.record(feature, AiSettings.QWEN_MODEL, r.inputTokens(), r.outputTokens());
        if ("length".equals(r.finishReason())) throw new IllegalStateException("Qwen 형식 답변이 끊김");
        return qwen.parse(r.text(), type);
    }

    <R> R call(java.util.function.Supplier<R> fn) {
        client();
        usageService.ensureUnderCap();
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
