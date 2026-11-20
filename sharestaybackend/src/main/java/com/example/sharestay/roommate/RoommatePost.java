package com.example.sharestay.roommate;

import com.example.sharestay.entity.User;
import jakarta.persistence.*;
import java.time.LocalDateTime;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/**
 * 룸메이트 구해요 글 (방이 없어도 올릴 수 있다).
 * kind: TOGETHER = 같이 방 구할 사람 찾아요, NEED_ROOM = 들어갈 방(룸메이트 자리) 찾아요
 */
@Entity
@Table(name = "roommate_posts", indexes = {
        @Index(name = "idx_rmpost_status", columnList = "status"),
        @Index(name = "idx_rmpost_author", columnList = "author_id")})
@Getter
@Setter
@NoArgsConstructor
public class RoommatePost {

    public static final String OPEN = "OPEN", CLOSED = "CLOSED", DELETED = "DELETED";
    public static final String TOGETHER = "TOGETHER", NEED_ROOM = "NEED_ROOM";

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 주소에 쓰는 글 코드 (예: P7KX3Q9) */
    @Column(length = 12, unique = true)
    private String code;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "author_id", nullable = false)
    private User author;

    @Column(nullable = false, length = 20)
    private String kind;

    @Column(nullable = false, length = 100)
    private String title;

    @Column(nullable = false, length = 2000)
    private String intro;

    /** 희망 지역 (쉼표로 구분, 예: "서울 마포구,서울 서대문구") */
    @Column(length = 300)
    private String regions;

    /** 월 예산 (원) */
    private Integer budgetMin;
    private Integer budgetMax;

    /** 희망 입주 시기 (예: 2026-12, 바로 가능) */
    @Column(length = 40)
    private String moveIn;

    /** 희망 거주 기간 (개월) */
    private Integer stayMonths;

    /** 본인 성별·연령대, 원하는 룸메이트 성별 */
    @Column(length = 20)
    private String myGender;

    @Column(length = 20)
    private String myAge;

    @Column(length = 20)
    private String preferredGender;

    /** 생활 패턴 태그 (쉼표) */
    @Column(length = 500)
    private String lifestyle;

    @Column(nullable = false, length = 12)
    private String status;

    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;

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
    void prePersist() {
        if (code == null) code = com.example.sharestay.publiccode.PublicCode.generate('P');
        if (status == null) status = OPEN;
        LocalDateTime now = com.example.sharestay.loginlog.LoginRecordService.now();
        if (createdAt == null) createdAt = now;
        updatedAt = now;
    }

    @PreUpdate
    void preUpdate() {
        updatedAt = com.example.sharestay.loginlog.LoginRecordService.now();
    }
}
