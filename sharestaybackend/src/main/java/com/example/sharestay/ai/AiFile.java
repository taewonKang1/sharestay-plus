package com.example.sharestay.ai;

import jakarta.persistence.*;
import java.time.Instant;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/** AI 비서에 올린 첨부파일(INPUT)과 AI가 만든 파일(OUTPUT) */
@Entity
@Table(name = "ai_files", indexes = @Index(name = "idx_ai_file_user", columnList = "userId"))
@Getter
@Setter
@NoArgsConstructor
public class AiFile {
    public static final String INPUT = "INPUT", OUTPUT = "OUTPUT";

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private Long userId;

    private Long conversationId;

    @Column(nullable = false, length = 200)
    private String name;

    @Column(nullable = false, length = 120)
    private String mediaType;

    private long size;

    @Column(nullable = false, length = 10)
    private String kind;

    /** Anthropic Files API 에 올린 id (코드 실행용) */
    @Column(length = 80)
    private String anthropicFileId;

    @Lob
    @Basic(fetch = FetchType.LAZY)
    @Column(columnDefinition = "LONGBLOB")
    private byte[] data;

    @Column(nullable = false)
    private Instant createdAt;
}
