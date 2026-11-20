package com.example.sharestay.ai;

import jakarta.persistence.*;
import java.time.Instant;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/** AI 비서 대화방 (회원별로 서버에 저장) */
@Entity
@Table(name = "ai_conversations", indexes = @Index(name = "idx_ai_conv_user", columnList = "userId,updatedAt"))
@Getter
@Setter
@NoArgsConstructor
public class AiConversation {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private Long userId;

    @Column(length = 120)
    private String title;

    /** 코드 실행 컨테이너 (파일·설치 패키지를 이어서 쓰려고 보관) */
    @Column(length = 80)
    private String containerId;

    @Column(nullable = false)
    private Instant createdAt;

    @Column(nullable = false)
    private Instant updatedAt;

    /** 회원이 지운 대화: 회원 화면에서는 사라지고, 관리자 활동 내역에는 남는다 */
    private Instant deletedAt;
}
