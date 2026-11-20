package com.example.sharestay.ai;

import jakarta.persistence.*;
import java.time.LocalDateTime;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/** AI 사용량: 날짜(한국 시간) × 기능별 호출 수·토큰·비용(백만분의 1달러) */
@Entity
@Table(name = "ai_usage_daily", uniqueConstraints = @UniqueConstraint(columnNames = {"day", "feature"}))
@Getter
@Setter
@NoArgsConstructor
public class AiUsage {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 10)
    private String day;

    @Column(nullable = false, length = 20)
    private String feature;

    private long calls;
    private long inputTokens;
    private long outputTokens;
    /** 추정 비용, 단위 = 1/1,000,000 달러 */
    private long costMicros;
    private LocalDateTime updatedAt;
}
