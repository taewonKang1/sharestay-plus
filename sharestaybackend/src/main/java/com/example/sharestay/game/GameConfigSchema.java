package com.example.sharestay.game;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 게임마다 바꿀 수 있는 난이도 항목. 서버가 기준(이름·범위·기본값)을 갖고,
 * 관리 화면은 이 목록으로 입력 칸을 만들고, 게임은 값만 받아 쓴다.
 * type: "num" 숫자 하나, "list" 숫자 목록(일차별 등, size 개).
 */
public final class GameConfigSchema {

    public record Field(String key, String group, String label, String help, String type,
                        double min, double max, double step, Object def, int size) {}

    private static Field num(String key, String group, String label, String help, double min, double max, double step, double def) {
        return new Field(key, group, label, help, "num", min, max, step, def, 0);
    }

    private static Field list(String key, String group, String label, String help, double min, double max, double step, double def, int size) {
        return new Field(key, group, label, help, "list", min, max, step, def, size);
    }

    public static final Map<String, String> TITLES = Map.of("zombie", "좀비 하우스", "racing", "칼치기 러시");

    public static final Map<String, List<Field>> FIELDS = new LinkedHashMap<>();

    static {
        FIELDS.put("zombie", List.of(
                num("zombieHp", "좀비", "좀비 체력 배율", "모든 일반 좀비 체력에 곱함", 0.2, 5, 0.05, 1),
                num("zombieSpeed", "좀비", "좀비 이동 속도 배율", "", 0.3, 3, 0.05, 1),
                num("zombieDamage", "좀비", "좀비 공격력 배율", "플레이어·벽·금고에 주는 피해", 0, 5, 0.05, 1),
                num("spawnCount", "좀비", "밤마다 나오는 좀비 수 배율", "", 0.2, 5, 0.05, 1),
                num("spawnInterval", "좀비", "웨이브 사이 간격 배율", "작을수록 몰아서 나옴", 0.3, 3, 0.05, 1),
                num("runnerRatio", "좀비", "빠른 좀비 비율 배율", "", 0, 3, 0.05, 1),
                list("daySpawn", "좀비", "일차별 좀비 수 배율 (1~15일)", "위 배율에 추가로 곱함", 0.2, 5, 0.05, 1, 15),
                num("bossHp", "보스", "보스 체력 배율", "", 0.2, 5, 0.05, 1),
                num("bossDamage", "보스", "보스 공격력 배율", "", 0, 5, 0.05, 1),
                num("playerHp", "플레이어", "플레이어 최대 체력 배율", "", 0.3, 5, 0.05, 1),
                num("playerDamage", "플레이어", "총 피해 배율", "", 0.2, 5, 0.05, 1),
                num("headshotMult", "플레이어", "헤드샷 피해 배수", "머리 명중 시 곱함", 1, 5, 0.1, 2),
                num("houseHp", "집", "집(외벽) 내구도 배율", "", 0.3, 5, 0.05, 1),
                num("vaultHp", "집", "금고 체력 배율", "", 0.3, 5, 0.05, 1),
                num("turretDamage", "터렛", "터렛 공격력 배율", "", 0.2, 5, 0.05, 1),
                num("turretPrice", "터렛", "터렛·업그레이드 가격 배율", "", 0.2, 5, 0.05, 1),
                num("shopPrice", "상점", "총·탄약·부품 가격 배율", "", 0.2, 5, 0.05, 1),
                num("coinReward", "경제", "처치·밤 보상 코인 배율", "", 0.2, 5, 0.05, 1),
                num("startCoins", "경제", "시작 코인", "새 게임 시작 시", 0, 100000, 50, 300),
                num("dayLength", "시간", "낮(정비) 시간 배율", "", 0.3, 3, 0.05, 1),
                num("nightLength", "시간", "밤 길이 배율", "", 0.3, 3, 0.05, 1)
        ));
        FIELDS.put("racing", List.of(
                num("trafficDensity", "교통", "교통량 배율", "", 0.2, 4, 0.05, 1),
                num("trafficMax", "교통", "동시 최대 차량 수", "", 5, 60, 1, 22),
                num("trafficSpeed", "교통", "일반 차 속도 배율", "", 0.5, 2, 0.05, 1),
                num("laneChangeRate", "교통", "일반 차 차선 변경 빈도 배율", "", 0, 3, 0.05, 1),
                num("rampMinutes", "교통", "최대 밀도까지 걸리는 시간(분)", "", 1, 20, 0.5, 6),
                num("lanes4At", "도로", "4차선이 되는 시간(초)", "", 10, 600, 5, 60),
                num("lanes5At", "도로", "5차선이 되는 시간(초)", "", 20, 900, 5, 150),
                num("regionInterval", "도로", "지역 바뀌는 간격(초)", "", 20, 600, 5, 60),
                num("playerMaxSpeed", "내 차", "최고 속도 배율", "", 0.5, 2, 0.05, 1),
                num("playerAccel", "내 차", "가속 배율", "", 0.3, 3, 0.05, 1),
                num("steering", "내 차", "조향 속도 배율", "", 0.3, 3, 0.05, 1),
                num("durability", "내 차", "내구도 배율", "", 0.3, 5, 0.05, 1),
                num("crashDamage", "충돌", "대충돌 피해 배율", "", 0, 5, 0.05, 1),
                num("grazeDamage", "충돌", "경미 충돌 피해 배율", "", 0, 5, 0.05, 1),
                num("nitroBoost", "니트로", "니트로 중 최고속도 배율", "니트로를 쓰는 동안 차 최고속도의 몇 배까지 올라가는지", 1, 5, 0.05, 1.5),
                num("nitroNoLimit", "니트로", "니트로 속도 제한 해제 (0=제한, 1=해제)", "1로 두면 니트로를 누르는 동안 속도가 끝없이 올라갑니다", 0, 1, 1, 0),
                num("maxCrashes", "충돌", "게임 끝나는 대충돌 횟수", "", 1, 20, 1, 3),
                num("closeGap", "칼치기", "칼치기 인정 간격(m)", "", 0.5, 4, 0.1, 2.1),
                num("superGap", "칼치기", "초근접 인정 간격(m)", "", 0.2, 2, 0.05, 0.9),
                num("comboTime", "칼치기", "콤보 유지 시간(초)", "", 1, 15, 0.5, 4),
                num("scoreMult", "보상", "점수 배율", "", 0.2, 5, 0.05, 1),
                num("coinMult", "보상", "코인 배율", "", 0.2, 5, 0.05, 1),
                num("nitroGain", "보상", "니트로 충전 배율", "", 0.2, 5, 0.05, 1),
                num("itemRate", "보상", "길 위 아이템 빈도 배율", "", 0, 5, 0.05, 1)
        ));
    }

    private GameConfigSchema() {}
}
