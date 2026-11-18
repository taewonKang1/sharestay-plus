package com.example.sharestay.loginlog;

import jakarta.persistence.*;
import java.time.LocalDateTime;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/**
 * 접속 이력: 로그인한 회원이 어떤 IP·기기로 사이트를 썼는지 (같은 IP·기기는 한 줄로 묶어 횟수와 마지막 시각만 갱신).
 * 자동 로그인 상태로 들어와도 남는다. 180일 지나면 지운다.
 */
@Entity
@Table(name = "access_records", indexes = {
        @Index(name = "idx_access_user_last", columnList = "user_id, last_seen_at"),
        @Index(name = "idx_access_key", columnList = "user_id, ip, device_name, browser")
})
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class AccessRecord {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Column(length = 64)
    private String ip;

    @Column(length = 8)
    private String country;

    /** 예: 휴대폰 (iPhone), 윈도우 PC, 애플 Mac */
    @Column(name = "device_name", length = 60)
    private String deviceName;

    @Column(length = 40)
    private String browser;

    @Column(length = 60)
    private String os;

    @Column(length = 400)
    private String userAgent;

    @Column(name = "first_seen_at", nullable = false)
    private LocalDateTime firstSeenAt;

    @Column(name = "last_seen_at", nullable = false)
    private LocalDateTime lastSeenAt;

    private long hits;

    /** 기기 상세 (브라우저가 알려 주는 값, 없으면 비움) */
    @Column(name = "cpu_arch", length = 40)
    private String cpuArch;

    @Column(name = "cpu_cores")
    private Integer cpuCores;

    @Column(name = "memory_gb")
    private Double memoryGb;

    @Column(name = "screen_resolution", length = 40)
    private String screenResolution;

    /** 새 값이 들어오면 갱신 (빈 값으로는 덮어쓰지 않는다) */
    void details(String cpuArch, Integer cpuCores, Double memoryGb, String screenResolution) {
        if (cpuArch != null) this.cpuArch = cpuArch;
        if (cpuCores != null) this.cpuCores = cpuCores;
        if (memoryGb != null) this.memoryGb = memoryGb;
        if (screenResolution != null) this.screenResolution = screenResolution;
    }

    AccessRecord(Long userId, String ip, String country, String deviceName, String browser, String os, String userAgent, LocalDateTime now) {
        this.userId = userId;
        this.ip = ip;
        this.country = country;
        this.deviceName = deviceName;
        this.browser = browser;
        this.os = os;
        this.userAgent = userAgent;
        this.firstSeenAt = now;
        this.lastSeenAt = now;
        this.hits = 1;
    }

    void touch(String country, String os, String userAgent, LocalDateTime now) {
        if (country != null) this.country = country;
        if (os != null) this.os = os;
        if (userAgent != null) this.userAgent = userAgent;
        this.lastSeenAt = now;
        this.hits++;
    }
}
