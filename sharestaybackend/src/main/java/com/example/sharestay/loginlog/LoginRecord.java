package com.example.sharestay.loginlog;

import jakarta.persistence.*;
import java.time.LocalDateTime;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** 로그인 기록: 관리자가 계정 도용·부정 사용을 살필 때 본다. 180일 지나면 지운다. */
@Entity
@Table(name = "login_records", indexes = {
        @Index(name = "idx_login_user_time", columnList = "user_id, created_at"),
        @Index(name = "idx_login_time", columnList = "created_at")
})
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class LoginRecord {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id")
    private Long userId;

    /** 입력한 아이디 (없는 아이디로 시도한 경우도 남긴다) */
    @Column(length = 120)
    private String username;

    /** PASSWORD / GOOGLE */
    @Column(length = 16, nullable = false)
    private String method;

    @Column(nullable = false)
    private boolean success;

    /** 실패 이유: BAD_CREDENTIALS / BANNED */
    @Column(length = 32)
    private String failReason;

    @Column(length = 64)
    private String ip;

    /** Cloudflare가 알려 주는 국가 코드 (KR 등) */
    @Column(length = 8)
    private String country;

    @Column(length = 400)
    private String userAgent;

    @Column(length = 40)
    private String browser;

    @Column(length = 40)
    private String os;

    /** PC / 모바일 / 태블릿 */
    @Column(length = 16)
    private String device;

    @Column(length = 40)
    private String language;

    /** 예: 휴대폰 (iPhone), 윈도우 PC, 애플 Mac */
    @Column(length = 60)
    private String deviceName;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;

    LoginRecord(Long userId, String username, String method, boolean success, String failReason,
                String ip, String country, String userAgent, String browser, String os, String device, String language) {
        this.userId = userId;
        this.username = username;
        this.method = method;
        this.success = success;
        this.failReason = failReason;
        this.ip = ip;
        this.country = country;
        this.userAgent = userAgent;
        this.browser = browser;
        this.os = os;
        this.device = device;
        this.language = language;
        this.deviceName = LoginRecordService.deviceName(userAgent, null);
        this.createdAt = LoginRecordService.now();
    }
}
