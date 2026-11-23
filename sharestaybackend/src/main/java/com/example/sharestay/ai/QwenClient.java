package com.example.sharestay.ai;

import com.anthropic.models.messages.ContentBlockParam;
import com.anthropic.models.messages.MessageParam;
import com.anthropic.models.messages.Tool;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.List;
import java.util.regex.Pattern;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

/**
 * 자체 서버의 Qwen 모델 (OpenAI 호환 /v1/chat/completions).
 * 주소·토큰은 환경변수로만 받는다: QWEN_BASE_URL (예: http://host:8088/v1), QWEN_API_KEY, QWEN_MODEL(선택).
 * 글자만 주고받는다. 이미지·파일·웹 검색·코드 실행은 Claude 쪽에서 처리한다.
 */
@Slf4j
@Component
public class QwenClient {

    private static final Pattern THINK = Pattern.compile("(?s)<think>.*?</think>");

    private final String baseUrl;
    private final String apiKey;
    private final String model;
    private final HttpClient http;
    private final ObjectMapper json = new ObjectMapper();

    public QwenClient() {
        this(System.getenv("QWEN_BASE_URL"), System.getenv("QWEN_API_KEY"), System.getenv("QWEN_MODEL"));
    }

    QwenClient(String baseUrl, String apiKey, String model) {
        String b = baseUrl == null ? "" : baseUrl.trim();
        while (b.endsWith("/")) b = b.substring(0, b.length() - 1);
        this.baseUrl = b;
        this.apiKey = apiKey == null ? "" : apiKey.trim();
        this.model = model == null || model.isBlank() ? "Qwen3.8-27B" : model.trim();
        this.http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();
        log.info("Qwen {}", configured() ? "연결 설정됨" : "꺼짐 (QWEN_BASE_URL 없음)");
    }

    public boolean configured() {
        return !baseUrl.isEmpty();
    }

    /** 한 번 호출하고 choices[0] 와 usage 를 돌려준다 */
    public Reply complete(ArrayNode messages, ArrayNode tools, ObjectNode responseFormat, long maxTokens) {
        if (!configured()) throw new IllegalStateException("Qwen 이 설정되지 않았어요.");
        ObjectNode body = json.createObjectNode();
        body.put("model", model);
        body.set("messages", messages);
        body.put("max_tokens", maxTokens);
        if (tools != null && !tools.isEmpty()) body.set("tools", tools);
        if (responseFormat != null) body.set("response_format", responseFormat);
        try {
            HttpRequest.Builder req = HttpRequest.newBuilder(URI.create(baseUrl + "/chat/completions"))
                    .timeout(Duration.ofSeconds(180))
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body)));
            if (!apiKey.isEmpty()) req.header("Authorization", "Bearer " + apiKey);
            HttpResponse<String> res = http.send(req.build(), HttpResponse.BodyHandlers.ofString());
            if (res.statusCode() / 100 != 2) {
                throw new IllegalStateException("Qwen 응답 " + res.statusCode() + ": "
                        + (res.body() == null ? "" : res.body().substring(0, Math.min(200, res.body().length()))));
            }
            JsonNode root = json.readTree(res.body());
            JsonNode choice = root.path("choices").path(0);
            if (choice.isMissingNode()) throw new IllegalStateException("Qwen 응답에 답이 없어요.");
            JsonNode usage = root.path("usage");
            return new Reply(choice.path("message"), choice.path("finish_reason").asText(""),
                    usage.path("prompt_tokens").asLong(0), usage.path("completion_tokens").asLong(0));
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("Qwen 호출이 중단됐어요.", e);
        } catch (java.io.IOException e) {
            throw new IllegalStateException("Qwen 서버에 연결하지 못했어요: " + e.getMessage(), e);
        }
    }

    public record Reply(JsonNode message, String finishReason, long inputTokens, long outputTokens) {
        public String text() {
            String t = message.path("content").isTextual() ? message.path("content").asText() : "";
            return THINK.matcher(t).replaceAll("").trim();
        }

        public boolean wantsTools() {
            return message.path("tool_calls").isArray() && !message.path("tool_calls").isEmpty();
        }
    }

    /** 이미지·파일 같은 글자 아닌 내용이 있으면 false (그런 요청은 Claude 가 맡는다) */
    public static boolean textOnly(List<MessageParam> messages) {
        for (MessageParam m : messages) {
            if (m.content().isString()) continue;
            for (ContentBlockParam b : m.content().asContentBlockParams()) {
                if (!b.isText()) return false;
            }
        }
        return true;
    }

    public static boolean textOnlyBlocks(List<ContentBlockParam> blocks) {
        return blocks.stream().allMatch(ContentBlockParam::isText);
    }

    /** system + Claude 형식 대화 → OpenAI 형식 messages */
    public ArrayNode toMessages(String system, List<MessageParam> messages) {
        ArrayNode out = json.createArrayNode();
        if (system != null && !system.isBlank()) out.addObject().put("role", "system").put("content", system);
        for (MessageParam m : messages) {
            String role = MessageParam.Role.ASSISTANT.equals(m.role()) ? "assistant" : "user";
            out.addObject().put("role", role).put("content", textOf(m));
        }
        return out;
    }

    public ArrayNode userMessage(String system, List<ContentBlockParam> blocks) {
        ArrayNode out = json.createArrayNode();
        if (system != null && !system.isBlank()) out.addObject().put("role", "system").put("content", system);
        StringBuilder sb = new StringBuilder();
        for (ContentBlockParam b : blocks) if (b.isText()) sb.append(sb.length() > 0 ? "\n" : "").append(b.asText().text());
        out.addObject().put("role", "user").put("content", sb.toString());
        return out;
    }

    private static String textOf(MessageParam m) {
        if (m.content().isString()) return m.content().asString();
        StringBuilder sb = new StringBuilder();
        for (ContentBlockParam b : m.content().asContentBlockParams()) {
            if (b.isText()) sb.append(sb.length() > 0 ? "\n" : "").append(b.asText().text());
        }
        return sb.toString();
    }

    /** Claude 도구 정의 → OpenAI function 도구 */
    public ArrayNode toTools(List<Tool> tools) {
        ArrayNode out = json.createArrayNode();
        for (Tool t : tools) {
            try {
                JsonNode def = com.anthropic.core.ObjectMappers.jsonMapper().valueToTree(t);
                ObjectNode fn = out.addObject().put("type", "function").putObject("function");
                fn.put("name", t.name());
                fn.put("description", t.description().orElse(""));
                fn.set("parameters", def.path("input_schema"));
            } catch (Exception e) {
                log.warn("도구 {} 변환 실패: {}", t.name(), e.getMessage());
            }
        }
        return out;
    }

    /** 정해진 형식(JSON 스키마)으로 답하게 하는 response_format */
    public ObjectNode jsonSchemaFormat(Class<?> type) {
        ObjectNode f = json.createObjectNode().put("type", "json_schema");
        ObjectNode js = f.putObject("json_schema");
        js.put("name", type.getSimpleName());
        js.put("strict", true);
        js.set("schema", schemaOf(type));
        return f;
    }

    /** 레코드 → JSON 스키마 (문자열·숫자·참거짓·목록·중첩 레코드). 설명은 @JsonPropertyDescription 에서 */
    ObjectNode schemaOf(Class<?> type) {
        ObjectNode s = json.createObjectNode().put("type", "object");
        ObjectNode props = s.putObject("properties");
        ArrayNode required = s.putArray("required");
        if (type.isRecord()) {
            for (var c : type.getRecordComponents()) {
                ObjectNode p = typeSchema(c.getType(), c.getGenericType());
                // 레코드 구성요소의 어노테이션은 접근자 메서드·필드로 옮겨 붙는다
                var d = c.getAccessor().getAnnotation(com.fasterxml.jackson.annotation.JsonPropertyDescription.class);
                if (d == null) {
                    try {
                        d = type.getDeclaredField(c.getName()).getAnnotation(com.fasterxml.jackson.annotation.JsonPropertyDescription.class);
                    } catch (NoSuchFieldException ignored) {
                        // 없음
                    }
                }
                if (d != null) p.put("description", d.value());
                props.set(c.getName(), p);
                required.add(c.getName());
            }
        }
        s.put("additionalProperties", false);
        return s;
    }

    private ObjectNode typeSchema(Class<?> raw, java.lang.reflect.Type generic) {
        if (raw == String.class) return json.createObjectNode().put("type", "string");
        if (raw == Boolean.class || raw == boolean.class) return json.createObjectNode().put("type", "boolean");
        if (raw == Integer.class || raw == int.class || raw == Long.class || raw == long.class
                || raw == Short.class || raw == short.class) return json.createObjectNode().put("type", "integer");
        if (Number.class.isAssignableFrom(raw) || raw == double.class || raw == float.class) return json.createObjectNode().put("type", "number");
        if (List.class.isAssignableFrom(raw)) {
            ObjectNode a = json.createObjectNode().put("type", "array");
            Class<?> item = String.class;
            if (generic instanceof java.lang.reflect.ParameterizedType pt && pt.getActualTypeArguments()[0] instanceof Class<?> c) item = c;
            a.set("items", typeSchema(item, item));
            return a;
        }
        if (raw.isRecord()) return schemaOf(raw);
        return json.createObjectNode().put("type", "string");
    }

    /** 형식 답변(JSON) → 레코드 */
    <T> T parse(String text, Class<T> type) {
        try {
            String t = text.trim();
            if (t.startsWith("```")) t = t.replaceAll("(?s)^```[a-zA-Z]*\\s*|\\s*```$", "");
            return json.copy().configure(com.fasterxml.jackson.databind.DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES, false)
                    .readValue(t, type);
        } catch (Exception e) {
            throw new IllegalStateException("Qwen 형식 답변을 읽지 못했어요: " + e.getMessage(), e);
        }
    }

    ObjectMapper json() {
        return json;
    }
}
