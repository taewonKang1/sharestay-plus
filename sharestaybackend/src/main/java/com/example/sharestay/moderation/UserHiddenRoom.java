package com.example.sharestay.moderation;

import jakarta.persistence.*;
import java.time.LocalDateTime;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/** 회원이 '이 방 숨기기'로 자기 목록에서 뺀 방 */
@Entity
@Table(name = "user_hidden_rooms",
        uniqueConstraints = @UniqueConstraint(name = "uk_hidden_room_user_room", columnNames = {"user_id", "room_id"}),
        indexes = @Index(name = "idx_hidden_room_room", columnList = "room_id"))
@Getter
@Setter
@NoArgsConstructor
public class UserHiddenRoom {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Column(name = "room_id", nullable = false)
    private Long roomId;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;

    @PrePersist
    void onCreate() {
        if (createdAt == null) createdAt = LocalDateTime.now();
    }
}
