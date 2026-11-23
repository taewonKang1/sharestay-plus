package com.example.sharestay.ai;

import static org.junit.jupiter.api.Assertions.*;

import com.anthropic.models.messages.ContentBlockParam;
import com.anthropic.models.messages.MessageParam;
import com.fasterxml.jackson.databind.JsonNode;
import java.util.List;
import org.junit.jupiter.api.Test;

class QwenClientTest {

    private final QwenClient q = new QwenClient("http://example.invalid/v1/", "t", null);

    @Test
    void schemaFromRecordIncludesDescriptionsAndNestedTypes() {
        JsonNode s = q.jsonSchemaFormat(AiController.Briefing.class).path("json_schema").path("schema");
        assertEquals("object", s.path("type").asText());
        assertEquals("string", s.path("properties").path("summary").path("type").asText());
        assertFalse(s.path("properties").path("summary").path("description").asText().isEmpty());
        JsonNode item = s.path("properties").path("items").path("items");
        assertEquals("integer", item.path("properties").path("id").path("type").asText());
        assertEquals(2, s.path("required").size());
    }

    @Test
    void parsesFencedJsonIntoRecord() {
        ScamCheckService.Verdict v = q.parse("```json\n{\"risk\":\"HIGH\",\"reason\":\"선입금\",\"extra\":1}\n```", ScamCheckService.Verdict.class);
        assertEquals("HIGH", v.risk());
        assertEquals("선입금", v.reason());
    }

    @Test
    void convertsToolsAndMessages() {
        JsonNode tools = q.toTools(List.of(new RoomSearchTool(null, null).definition()));
        JsonNode fn = tools.path(0).path("function");
        assertEquals(RoomSearchTool.NAME, fn.path("name").asText());
        assertEquals("object", fn.path("parameters").path("type").asText());
        assertTrue(fn.path("parameters").path("properties").has("maxRent"));

        JsonNode msgs = q.toMessages("sys", List.of(MessageParam.ofUser("안녕"), MessageParam.ofAssistant("네")));
        assertEquals("system", msgs.path(0).path("role").asText());
        assertEquals("assistant", msgs.path(2).path("role").asText());
        assertTrue(QwenClient.textOnly(List.of(MessageParam.ofUser("x"))));
        assertTrue(QwenClient.textOnlyBlocks(List.of(ContentBlockParam.ofText(
                com.anthropic.models.messages.TextBlockParam.builder().text("x").build()))));
    }
}
