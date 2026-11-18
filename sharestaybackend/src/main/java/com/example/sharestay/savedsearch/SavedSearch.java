package com.example.sharestay.savedsearch;

import com.example.sharestay.entity.User;
import jakarta.persistence.*;
import java.time.LocalDateTime;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/** 저장한 방 검색 조건. lastSeenAt 이후에 등록된 방을 '새 방'으로 센다. */
@Entity
@Table(name = "saved_search", indexes = @Index(name = "idx_saved_search_user", columnList = "user_id"))
@Getter
@Setter
@NoArgsConstructor
public class SavedSearch {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @Column(nullable = false, length = 60)
    private String name;

    @Column(length = 50)
    private String region;

    @Column(length = 50)
    private String district;

    @Column(length = 30)
    private String type;

    private Double minPrice;

    private Double maxPrice;

    @Column(length = 100)
    private String keyword;

    /** 쉼표로 구분한 편의시설 (모두 포함해야 함) */
    @Column(length = 300)
    private String facilities;

    /** 마지막으로 결과를 확인한 시각 (방 번호는 TiDB에서 순서대로 늘지 않아 시각으로 판단) */
    private LocalDateTime lastSeenAt;

    private LocalDateTime createdAt;
}
