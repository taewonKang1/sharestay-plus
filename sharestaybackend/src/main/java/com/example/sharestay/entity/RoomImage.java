package com.example.sharestay.entity;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import jakarta.persistence.*;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Entity
@NoArgsConstructor(force = true)
@Data
@JsonIgnoreProperties("room") // 순환 참조 방지
public class RoomImage {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(nullable = false, updatable = false, name = "image_id")
    private Long id;

    // 1:N
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "room_id")
    private Room room;

    @Column(nullable = false)
    private String imageUrl;

    /** 사진 유사도 비교용 64비트 dHash (계산 못 한 사진은 null) */
    @Column
    private Long phash;

    public RoomImage(Room room, String imageUrl) {
        this.room = room;
        this.imageUrl = imageUrl;
    }
}
