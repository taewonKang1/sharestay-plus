package com.example.sharestay.activitylog;

import jakarta.persistence.*;
import java.time.Instant;
import lombok.Getter;
import lombok.Setter;

/** 방문자(브라우저 하나) 기록: 비회원도 남는다. 로그인하면 linkedUserId 로 회원과 이어진다 */
@Entity
@Table(name = "visitors", indexes = {
        @Index(name = "uk_visitors_vid", columnList = "visitorId", unique = true),
        @Index(name = "idx_visitors_last", columnList = "lastSeen")})
@Getter
@Setter
public class Visitor {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @Column(length = 40, nullable = false)
    private String visitorId;
    private Long linkedUserId;
    private Instant firstSeen;
    private Instant lastSeen;
    private Integer pageViews;
    @Column(length = 64) private String ip;
    @Column(length = 8) private String country;
    @Column(length = 40) private String browser;
    @Column(length = 40) private String os;
    @Column(length = 60) private String deviceName;
    @Column(length = 400) private String userAgent;
    @Column(length = 40) private String screen;
    @Column(length = 40) private String language;
    @Column(length = 60) private String timezone;
    @Column(length = 40) private String network;
    @Column(length = 300) private String referrer;
    @Column(length = 300) private String landing;
    @Column(length = 300) private String utm;
    @Column(length = 300) private String lastPath;
}
