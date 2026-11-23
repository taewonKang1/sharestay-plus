package com.example.sharestay.ai;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class GameAiControllerTest {

    @Test
    void cleanClampsAndDropsUnknownValues() {
        var s = GameAiController.clean(new GameAiController.Stats("hack", -5, 99999, 0, -1, null, 400, null, null,
                "W9", List.of("W1", "X", "W1", "W5"), null));
        assertThat(s.kind()).isEqualTo("briefing");
        assertThat(s.wave()).isEqualTo(1);
        assertThat(s.hp()).isEqualTo(9999);
        assertThat(s.maxHp()).isEqualTo(1);
        assertThat(s.coins()).isZero();
        assertThat(s.accuracy()).isEqualTo(100);
        assertThat(s.weapon()).isEqualTo("W1");
        assertThat(s.weapons()).containsExactly("W1", "W5");
    }

    @Test
    void viewCapsRewardAndTextLength() {
        var in = GameAiController.clean(null);
        var b = new GameAiController.Briefing("아주아주아주아주아주 긴 제목입니다 정말로", "가".repeat(300), "팁",
                new GameAiController.Mission("kills", 9999, 100000, "", "미션"));
        Map<String, Object> v = GameAiController.view(in, b, "ai");
        assertThat(((String) v.get("title")).length()).isLessThanOrEqualTo(20);
        assertThat(((String) v.get("message")).length()).isLessThanOrEqualTo(90);
        @SuppressWarnings("unchecked") Map<String, Object> m = (Map<String, Object>) v.get("mission");
        assertThat(m.get("reward")).isEqualTo(GameAiController.MAX_REWARD);
        assertThat(m.get("target")).isEqualTo(50);
    }

    @Test
    void longTextEndsAtSentence() {
        String t = GameAiController.sentences("첫 문장이에요. 두 번째 문장도 꽤 길게 이어지는데 여기서 넘쳐 버려요 정말로 길어요", 30);
        assertThat(t).isEqualTo("첫 문장이에요.");
        assertThat(GameAiController.sentences("짧아요.", 30)).isEqualTo("짧아요.");
    }

    @Test
    void emptyBriefingMissionGetsDefault() {
        var in = GameAiController.clean(new GameAiController.Stats("briefing", 3, 50, 100, 0, 10, 50, 60, 2, "W1", null, false));
        var b = new GameAiController.Briefing("t", "m", "tip", new GameAiController.Mission("none", 0, 0, "", ""));
        assertThat(((Map<?, ?>) GameAiController.view(in, b, "ai").get("mission")).get("type")).isEqualTo("kills");
    }

    @Test
    void gameoverAndBadMissionBecomeNone() {
        var over = GameAiController.clean(new GameAiController.Stats("gameover", 3, 0, 100, 10, 20, 50, 100, 3, "W1", null, false));
        var b = new GameAiController.Briefing("t", "m", "tip", new GameAiController.Mission("kills", 5, 20, "", "x"));
        assertThat(((Map<?, ?>) GameAiController.view(over, b, "ai").get("mission")).get("type")).isEqualTo("none");
        var in = GameAiController.clean(null);
        var bad = new GameAiController.Briefing("t", "m", "tip", new GameAiController.Mission("weapon", 5, 20, "ZZ", "x"));
        assertThat(((Map<?, ?>) GameAiController.view(over, bad, "ai").get("mission")).get("type")).isEqualTo("none");
        assertThat(GameAiController.fallback(in).mission().reward()).isLessThanOrEqualTo(GameAiController.MAX_REWARD);
    }
}
