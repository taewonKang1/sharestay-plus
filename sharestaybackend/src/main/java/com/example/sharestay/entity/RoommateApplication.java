package com.example.sharestay.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.LocalDateTime;

/** 게스트가 방(룸메이트 자리)에 보내는 입주 신청 */
@Entity
@Table(name = "roommate_application", indexes = {
        @Index(name = "idx_app_room", columnList = "room_id"),
        @Index(name = "idx_app_applicant", columnList = "applicant_id")
})
@Getter
@Setter
@NoArgsConstructor
public class RoommateApplication {

    public static final String PENDING = "PENDING";
    public static final String ACCEPTED = "ACCEPTED";
    public static final String REJECTED = "REJECTED";
    public static final String CANCELLED = "CANCELLED";

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "application_id")
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "room_id", nullable = false)
    private Room room;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "applicant_id", nullable = false)
    private User applicant;

    @Column(length = 1000, nullable = false)
    private String message;

    /** 희망 입주 시기 (자유 입력, 선택) */
    @Column(length = 100)
    private String moveInDate;

    @Column(length = 20, nullable = false)
    private String status = PENDING;

    /** 호스트가 수락/거절 시 남기는 메모 (선택) */
    @Column(length = 500)
    private String hostNote;

    @Column(nullable = false)
    private LocalDateTime createdAt;

    private LocalDateTime updatedAt;

    @PrePersist
    void onCreate() {
        if (createdAt == null) createdAt = LocalDateTime.now();
        if (updatedAt == null) updatedAt = createdAt;
    }

    @PreUpdate
    void onUpdate() {
        updatedAt = LocalDateTime.now();
    }
}
