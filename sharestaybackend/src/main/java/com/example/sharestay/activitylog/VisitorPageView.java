package com.example.sharestay.activitylog;

import jakarta.persistence.*;
import java.time.Instant;
import lombok.Getter;
import lombok.Setter;

/** 방문자가 본 화면 (화면이 바뀔 때마다 한 줄) */
@Entity
@Table(name = "visitor_page_views", indexes = {
        @Index(name = "idx_vpv_vid", columnList = "visitorId,createdAt"),
        @Index(name = "idx_vpv_created", columnList = "createdAt")})
@Getter
@Setter
public class VisitorPageView {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @Column(length = 40, nullable = false)
    private String visitorId;
    private Long userId;
    @Column(length = 300, nullable = false)
    private String path;
    @Column(length = 200)
    private String title;
    @Column(nullable = false)
    private Instant createdAt;
}
