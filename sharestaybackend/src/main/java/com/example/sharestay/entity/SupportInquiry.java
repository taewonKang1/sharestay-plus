package com.example.sharestay.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.LocalDateTime;

/** 고객센터 문의 (비회원도 작성 가능, 관리자가 답변) */
@Entity
@Table(name = "support_inquiry", indexes = @Index(name = "idx_inq_user", columnList = "user_id"))
@Getter
@Setter
@NoArgsConstructor
public class SupportInquiry {

    public static final String OPEN = "OPEN";
    public static final String ANSWERED = "ANSWERED";

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "inquiry_id")
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "user_id")
    private User user;

    @Column(length = 50, nullable = false)
    private String name;

    @Column(length = 120, nullable = false)
    private String email;

    /** GENERAL, ROOM, ACCOUNT, PASSWORD_RESET, REPORT, ETC */
    @Column(length = 30, nullable = false)
    private String category;

    @Column(length = 120, nullable = false)
    private String title;

    @Column(length = 3000, nullable = false)
    private String content;

    @Column(length = 20, nullable = false)
    private String status = OPEN;

    @Column(length = 3000)
    private String answer;

    private LocalDateTime answeredAt;

    /** AI가 만든 답변 초안 (운영진만 봄) */
    @Column(length = 4000)
    private String aiDraft;

    /** AI가 자동으로 보낸 답변이면 true */
    private Boolean answeredByAi;

    @Column(nullable = false)
    private LocalDateTime createdAt;

    @PrePersist
    void onCreate() {
        createdAt = LocalDateTime.now();
    }
}
