package com.example.sharestay.safety;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.annotation.PostConstruct;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Service;

/**
 * 공공데이터로 만든 지역 안전도(district_safety.json)를 읽어 주소로 찾아 준다.
 * 데이터 갱신은 scripts/safety/build_safety_data.py 참고.
 */
@Slf4j
@Service
public class SafetyDataService {

    private static final Map<String, String> SIDO_ALIASES = new HashMap<>();

    static {
        String[][] table = {
                {"서울", "서울", "서울시", "서울특별시"},
                {"부산", "부산", "부산시", "부산광역시"},
                {"대구", "대구", "대구시", "대구광역시"},
                {"인천", "인천", "인천시", "인천광역시"},
                {"광주", "광주", "광주시", "광주광역시"},
                {"대전", "대전", "대전시", "대전광역시"},
                {"울산", "울산", "울산시", "울산광역시"},
                {"세종", "세종", "세종시", "세종특별자치시"},
                {"경기", "경기", "경기도"},
                {"강원", "강원", "강원도", "강원특별자치도"},
                {"충북", "충북", "충청북도"},
                {"충남", "충남", "충청남도"},
                {"전북", "전북", "전라북도", "전북특별자치도"},
                {"전남", "전남", "전라남도"},
                {"경북", "경북", "경상북도"},
                {"경남", "경남", "경상남도"},
                {"제주", "제주", "제주도", "제주특별자치도"},
        };
        for (String[] row : table) {
            for (int i = 1; i < row.length; i++) SIDO_ALIASES.put(row[i], row[0]);
        }
    }

    private final ObjectMapper objectMapper;
    private final Map<String, DistrictSafety> sidoIndex = new HashMap<>();
    private final Map<String, DistrictSafety> sigunguIndex = new HashMap<>();
    private final List<DistrictSafety> districts = new ArrayList<>();
    private JsonNode sources;
    private String method;

    public SafetyDataService(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
    }

    @PostConstruct
    void load() {
        try (InputStream in = new ClassPathResource("safety/district_safety.json").getInputStream()) {
            JsonNode root = objectMapper.readTree(in);
            sources = root.path("generatedFrom");
            method = root.path("method").asText();
            for (JsonNode node : root.path("districts")) {
                DistrictSafety d = objectMapper.treeToValue(node, DistrictSafety.class);
                districts.add(d);
                if (d.isSido()) {
                    sidoIndex.put(d.sidoShort(), d);
                } else {
                    sigunguIndex.put(key(d.sidoShort(), d.sigungu()), d);
                    if (d.aliases() != null) {
                        for (String alias : d.aliases()) sigunguIndex.putIfAbsent(key(d.sidoShort(), alias), d);
                    }
                }
            }
            log.info("지역 안전도 {}곳을 불러왔습니다.", districts.size());
        } catch (IOException e) {
            log.warn("지역 안전도 데이터를 불러오지 못했습니다: {}", e.getMessage());
        }
    }

    private static String key(String sido, String sigungu) {
        return sido + "|" + sigungu;
    }

    /** 주소 앞부분(시도, 시군구)으로 안전도를 찾는다. 시군구를 못 찾으면 시도 값을 준다. */
    public Optional<DistrictSafety> findByAddress(String address) {
        if (address == null || address.isBlank()) return Optional.empty();
        String[] tokens = address.trim().split("\\s+");
        String first = tokens[0];
        String second = tokens.length > 1 ? tokens[1] : "";

        String sido;
        if (first.equals("전남광주통합특별시") || first.equals("전남광주")) {
            // 2026년 통합. 2025년 통계 기준으로 구는 광주, 시·군은 전남
            sido = second.endsWith("구") ? "광주" : "전남";
        } else {
            sido = SIDO_ALIASES.get(first);
            if (sido == null) {
                // "서울종로구"처럼 붙여 쓴 주소
                sido = SIDO_ALIASES.keySet().stream()
                        .filter(first::startsWith)
                        .max(Comparator.comparingInt(String::length))
                        .map(SIDO_ALIASES::get)
                        .orElse(null);
                if (sido != null) {
                    String matched = SIDO_ALIASES.keySet().stream().filter(first::startsWith)
                            .max(Comparator.comparingInt(String::length)).orElse("");
                    second = first.substring(matched.length());
                }
            }
        }
        if (sido == null) return Optional.empty();

        if (!second.isBlank()) {
            DistrictSafety d = sigunguIndex.get(key(sido, second));
            if (d == null && second.length() > 2) {
                // "수원시장안구" → 수원시
                int idx = second.indexOf('시');
                if (idx > 0 && idx < second.length() - 1) d = sigunguIndex.get(key(sido, second.substring(0, idx + 1)));
            }
            if (d != null) return Optional.of(d);
        }
        return Optional.ofNullable(sidoIndex.get(sido));
    }

    public Optional<RoomSafety> roomSafety(String address) {
        return findByAddress(address).map(RoomSafety::of);
    }

    /** sido가 있으면 그 시도의 시군구, 없으면 시도 목록 */
    public List<DistrictSafety> list(String sido, boolean safestFirst, int limit) {
        String shortSido = sido == null || sido.isBlank() ? null : SIDO_ALIASES.getOrDefault(sido.trim(), sido.trim());
        Comparator<DistrictSafety> order = Comparator.comparingInt(DistrictSafety::safetyScore);
        if (safestFirst) order = order.reversed();
        return districts.stream()
                .filter(d -> shortSido == null ? d.isSido() : !d.isSido() && d.sidoShort().equals(shortSido))
                .sorted(order.thenComparing(DistrictSafety::name))
                .limit(Math.max(1, Math.min(limit, 300)))
                .toList();
    }

    public JsonNode sources() {
        return sources;
    }

    public String method() {
        return method;
    }
}
