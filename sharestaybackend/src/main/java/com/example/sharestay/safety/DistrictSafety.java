package com.example.sharestay.safety;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import java.util.List;

/** 시도·시군구 한 곳의 안전도 (src/main/resources/safety/district_safety.json 한 줄) */
@JsonIgnoreProperties(ignoreUnknown = true)
public record DistrictSafety(
        String sido,
        String sidoShort,
        String sigungu,
        String name,
        int safetyScore,
        int crimeGrade,
        int lifeSafetyGrade,
        int trafficGrade,
        int fireGrade,
        int suicideGrade,
        int infectionGrade,
        double crimesPer10k,
        double crimeRatePercentile,
        String crimeLevel,
        long population,
        List<String> aliases
) {
    public boolean isSido() {
        return sigungu == null || sigungu.isBlank();
    }

    /** 화면 표시용 짧은 이름: 서울 종로구, 세종특별자치시 */
    public String displayName() {
        return isSido() ? sido : sidoShort + " " + sigungu;
    }

    public String level() {
        return safetyScore >= 70 ? "안전" : safetyScore >= 40 ? "보통" : "주의";
    }
}
