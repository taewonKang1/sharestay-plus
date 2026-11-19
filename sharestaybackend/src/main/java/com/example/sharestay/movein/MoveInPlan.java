package com.example.sharestay.movein;

import jakarta.persistence.*;
import java.time.LocalDate;
import java.time.LocalDateTime;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/** 수락된 룸메이트 신청 하나의 입주 준비 (계약 전 확인, 생활 약속서, 입주일, 공과금 나누기) */
@Entity
@Table(name = "move_in_plans")
@Getter
@Setter
@NoArgsConstructor
public class MoveInPlan {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "application_id", nullable = false, unique = true)
    private Long applicationId;

    /** 확인 목록: {"registry_owner":{"done":true,"by":"닉네임","at":"..."}} */
    @Column(length = 4000)
    private String checklist;

    private LocalDate moveInDate;

    /** 셰어 생활 약속서 본문 (바뀌면 두 사람 동의를 다시 받는다) */
    @Column(length = 4000)
    private String agreement;

    private LocalDateTime hostAgreedAt;
    private LocalDateTime guestAgreedAt;

    /** 공과금: {"headcount":2,"items":[{"name":"전기","amount":40000}]} */
    @Column(length = 2000)
    private String bills;

    private LocalDateTime updatedAt;

    @Column(length = 60)
    private String updatedBy;
}
