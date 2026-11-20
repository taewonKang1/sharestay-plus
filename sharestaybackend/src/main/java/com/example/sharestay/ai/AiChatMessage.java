package com.example.sharestay.ai;

import jakarta.persistence.*;
import java.time.Instant;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/** AI 비서 대화의 질문·답변 한 개. 답변은 PENDING 으로 만든 뒤 백그라운드에서 채운다 */
@Entity
@Table(name = "ai_chat_messages", indexes = @Index(name = "idx_ai_msg_conv", columnList = "conversationId,id"))
@Getter
@Setter
@NoArgsConstructor
public class AiChatMessage {
    public static final String PENDING = "PENDING", DONE = "DONE", ERROR = "ERROR";

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private Long conversationId;

    /** user / assistant */
    @Column(nullable = false, length = 10)
    private String role;

    @Column(columnDefinition = "MEDIUMTEXT")
    private String content;

    @Column(nullable = false, length = 10)
    private String status = DONE;

    /** 진행 상황 (예: 웹 검색 중) */
    @Column(length = 120)
    private String activity;

    @Column(length = 40)
    private String model;

    private long inputTokens;
    private long outputTokens;
    private long costMicros;

    /** 질문에 붙인 파일 id 목록 (쉼표) */
    @Column(length = 200)
    private String attachmentIds;

    /** AI가 만든 파일 id 목록 (쉼표) */
    @Column(length = 400)
    private String outputIds;

    /** 이 질문에 켠 도구·스킬 (쉼표) */
    @Column(length = 200)
    private String tools;

    @Column(length = 300)
    private String skills;

    @Column(nullable = false)
    private Instant createdAt;

    private Instant finishedAt;
}
