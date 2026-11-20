package com.example.sharestay.activitylog;

import jakarta.persistence.*;
import java.time.Instant;
import lombok.Getter;
import lombok.Setter;

/** 위치 기록: 지도에서 "내 위치"를 허용했을 때 받은 좌표 */
@Entity
@Table(name = "location_logs", indexes = {
        @Index(name = "idx_location_logs_user", columnList = "userId,createdAt"),
        @Index(name = "idx_location_logs_created", columnList = "createdAt")})
@Getter
@Setter
public class LocationLog {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    private Long userId;
    @Column(length = 40)
    private String visitorId;
    @Column(length = 30, nullable = false)
    private String page;
    private double lat;
    private double lng;
    private Double accuracyM;
    @Column(length = 64)
    private String ip;
    @Column(nullable = false)
    private Instant createdAt;
}
