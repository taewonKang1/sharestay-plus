package com.example.sharestay.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.LocalDateTime;

/** 입주가 수락된 게스트가 남기는 방/호스트 후기 */
@Entity
@Table(name = "room_review",
        uniqueConstraints = @UniqueConstraint(name = "uk_review_room_author", columnNames = {"room_id", "author_id"}),
        indexes = @Index(name = "idx_review_room", columnList = "room_id"))
@Getter
@Setter
@NoArgsConstructor
public class RoomReview {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "review_id")
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "room_id", nullable = false)
    private Room room;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "author_id", nullable = false)
    private User author;

    @Column(nullable = false)
    private int rating;

    @Column(length = 1000, nullable = false)
    private String content;

    @Column(nullable = false)
    private LocalDateTime createdAt;

    /** 운영진이 가린 글 (null이면 보임) */
    @Column
    private Boolean hidden;

    @Column(length = 300)
    private String hiddenReason;

    @Column
    private java.time.LocalDateTime hiddenAt;

    /** 가린 운영진 회원 번호(id) */
    @Column
    private Long hiddenBy;

    public boolean isHiddenByAdmin() { return Boolean.TRUE.equals(hidden); }

    /** 운영진 가리기·다시 보이기 */
    public void applyHidden(boolean hide, String reason, Long adminId) {
        this.hidden = hide ? Boolean.TRUE : null;
        this.hiddenReason = hide ? reason : null;
        this.hiddenAt = hide ? java.time.LocalDateTime.now() : null;
        this.hiddenBy = hide ? adminId : null;
    }

    @PrePersist
    void onCreate() {
        if (createdAt == null) createdAt = LocalDateTime.now();
    }
}
