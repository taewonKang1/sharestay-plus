package com.example.sharestay.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;

/** 업로드 이미지를 DB에 저장 (외부 스토리지 없이 무료 운영용). */
@Entity
@Table(name = "stored_file")
@Getter
@NoArgsConstructor
public class StoredFile {

    @Id
    @Column(length = 64)
    private String id;

    @Column(nullable = false, length = 100)
    private String contentType;

    @Lob
    @Basic(fetch = FetchType.LAZY)
    @Column(nullable = false, columnDefinition = "LONGBLOB")
    private byte[] data;

    private LocalDateTime createdAt;

    public StoredFile(String id, String contentType, byte[] data) {
        this.id = id;
        this.contentType = contentType;
        this.data = data;
        this.createdAt = LocalDateTime.now();
    }
}
