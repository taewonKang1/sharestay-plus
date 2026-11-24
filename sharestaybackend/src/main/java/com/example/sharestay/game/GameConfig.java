package com.example.sharestay.game;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Lob;
import jakarta.persistence.Table;
import java.time.Instant;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** 미니게임 난이도 설정 (운영진이 관리 화면에서 바꾼다). 값은 스키마로 검증된 JSON. */
@Entity
@Table(name = "game_configs")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class GameConfig {

    @Id
    @Column(name = "game_key", length = 32)
    private String game;

    @Lob
    @Column(name = "values_json", columnDefinition = "TEXT")
    private String valuesJson;

    private Instant updatedAt;

    @Column(length = 120)
    private String updatedBy;

    public GameConfig(String game) {
        this.game = game;
    }

    public void update(String valuesJson, String by) {
        this.valuesJson = valuesJson;
        this.updatedBy = by;
        this.updatedAt = Instant.now();
    }
}
