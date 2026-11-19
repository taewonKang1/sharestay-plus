package com.example.sharestay.push;

import jakarta.persistence.*;
import java.time.LocalDateTime;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** 브라우저(기기)별 푸시 구독 정보 */
@Entity
@Table(name = "push_subscriptions", indexes = @Index(name = "idx_push_user", columnList = "user_id"))
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class PushSubscription {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Column(nullable = false, unique = true, length = 700)
    private String endpoint;

    @Column(nullable = false, length = 200)
    private String p256dh;

    @Column(nullable = false, length = 100)
    private String auth;

    @Column(length = 60)
    private String deviceName;

    private LocalDateTime createdAt;

    PushSubscription(Long userId, String endpoint, String p256dh, String auth, String deviceName, LocalDateTime now) {
        this.userId = userId;
        this.endpoint = endpoint;
        this.p256dh = p256dh;
        this.auth = auth;
        this.deviceName = deviceName;
        this.createdAt = now;
    }

    void reassign(Long userId, String p256dh, String auth, String deviceName) {
        this.userId = userId;
        this.p256dh = p256dh;
        this.auth = auth;
        this.deviceName = deviceName;
    }
}
