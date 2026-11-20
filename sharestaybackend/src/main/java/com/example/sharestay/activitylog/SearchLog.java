package com.example.sharestay.activitylog;

import jakarta.persistence.*;
import java.time.Instant;
import lombok.Getter;
import lombok.Setter;

/** 검색 기록: 방 찾기·지도·룸메이트·첫 화면 검색 (회원 또는 비회원 방문자) */
@Entity
@Table(name = "search_logs", indexes = {
        @Index(name = "idx_search_logs_user", columnList = "userId,createdAt"),
        @Index(name = "idx_search_logs_created", columnList = "createdAt")})
@Getter
@Setter
public class SearchLog {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    private Long userId;
    @Column(length = 40)
    private String visitorId;
    /** rooms | map | roommates | home | ... */
    @Column(length = 30, nullable = false)
    private String page;
    @Column(length = 200)
    private String keyword;
    /** 조건 전체 (JSON) */
    @Column(length = 2000)
    private String params;
    private Integer resultCount;
    @Column(length = 64)
    private String ip;
    @Column(length = 200)
    private String userAgent;
    @Column(nullable = false)
    private Instant createdAt;
}
