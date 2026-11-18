package com.example.sharestay.config;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * ddl-auto=update 는 NOT NULL 을 풀어 주지 않으므로 필요한 변경만 한 번 적용한다.
 * - conversation.room_id: 운영진 1:1 대화는 방이 없어 NULL 허용
 */
@Component
@RequiredArgsConstructor
@Slf4j
public class SchemaFixes {

    private final JdbcTemplate jdbc;

    @EventListener(ApplicationReadyEvent.class)
    public void apply() {
        try {
            Integer notNull = jdbc.queryForObject(
                    "select count(*) from information_schema.columns where table_schema = database() "
                            + "and table_name = 'conversation' and column_name = 'room_id' and is_nullable = 'NO'",
                    Integer.class);
            if (notNull != null && notNull > 0) {
                jdbc.execute("alter table conversation modify room_id bigint null");
                log.info("conversation.room_id 를 NULL 허용으로 바꿨습니다 (운영진 1:1 대화용)");
            }
        } catch (Exception e) {
            log.warn("스키마 보정 실패 (운영진 1:1 대화를 열 수 없을 수 있음): {}", e.getMessage());
        }
    }
}
