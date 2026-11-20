package com.example.sharestay.ai;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/** 만든 운영 브리핑을 저장해 두고 다시 열어도 보이게 한다 */
@Entity
@Table(name = "ai_briefings")
@Getter
@Setter
@NoArgsConstructor
public class AiBriefingRecord {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private Instant createdAt;

    @Column(length = 120)
    private String createdBy;

    @Column(length = 40)
    private String model;

    /** Briefing JSON */
    @Column(nullable = false, columnDefinition = "TEXT")
    private String content;
}
