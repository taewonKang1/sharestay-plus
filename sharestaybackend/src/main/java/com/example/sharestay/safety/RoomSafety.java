package com.example.sharestay.safety;

/** 방 응답에 붙는 안전도 요약. scope는 SIGUNGU(시군구 기준) 또는 SIDO(시도 기준) */
public record RoomSafety(
        String region,
        String scope,
        int safetyScore,
        String level,
        int crimeGrade,
        int lifeSafetyGrade,
        int trafficGrade,
        double crimesPer10k,
        String crimeLevel
) {
    public static RoomSafety of(DistrictSafety d) {
        return new RoomSafety(
                d.displayName(),
                d.isSido() ? "SIDO" : "SIGUNGU",
                d.safetyScore(),
                d.level(),
                d.crimeGrade(),
                d.lifeSafetyGrade(),
                d.trafficGrade(),
                d.crimesPer10k(),
                d.crimeLevel());
    }
}
