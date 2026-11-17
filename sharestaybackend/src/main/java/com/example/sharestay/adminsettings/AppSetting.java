package com.example.sharestay.adminsettings;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** 운영 설정 값 (예: 권한 변경 비밀번호 해시) */
@Entity
@Table(name = "app_settings")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class AppSetting {

    @Id
    @Column(name = "setting_key", length = 64)
    private String key;

    @Column(name = "setting_value", length = 255)
    private String value;

    private Instant updatedAt;

    @Column(length = 120)
    private String updatedBy;

    public AppSetting(String key) {
        this.key = key;
    }

    public void update(String value, String by) {
        this.value = value;
        this.updatedBy = by;
        this.updatedAt = Instant.now();
    }
}
