package com.example.sharestay.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.LocalDateTime;

/** 방 하나를 두고 게스트와 호스트가 주고받는 1:1 문의 대화방 */
@Entity
@Table(name = "conversation",
        uniqueConstraints = @UniqueConstraint(name = "uk_conv_room_guest", columnNames = {"room_id", "guest_id"}),
        indexes = {
                @Index(name = "idx_conv_guest", columnList = "guest_id"),
                @Index(name = "idx_conv_host", columnList = "host_user_id")
        })
@Getter
@Setter
@NoArgsConstructor
public class Conversation {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "conversation_id")
    private Long id;

    /** 방 문의 대화의 방. 운영진 1:1 대화는 방이 없다(null). */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "room_id")
    private Room room;

    /** 운영진(관리자)이 회원에게 직접 연 대화 */
    private Boolean support;

    /** 룸메이트 구해요 글에서 시작한 대화 (방 없음) */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "post_id")
    private com.example.sharestay.roommate.RoommatePost post;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "guest_id", nullable = false)
    private User guest;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "host_user_id", nullable = false)
    private User hostUser;

    @Column(nullable = false)
    private LocalDateTime createdAt;

    private LocalDateTime lastMessageAt;

    @Column(length = 200)
    private String lastMessagePreview;

    public boolean isSupportThread() { return Boolean.TRUE.equals(support); }

    @PrePersist
    void onCreate() {
        if (createdAt == null) createdAt = LocalDateTime.now();
    }
}
