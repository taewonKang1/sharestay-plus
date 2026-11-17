package com.example.sharestay.controller;

import com.example.sharestay.safety.DistrictSafety;
import com.example.sharestay.safety.RoomSafety;
import com.example.sharestay.safety.SafetyDataService;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** 공공데이터 기반 지역 안전도 (로그인 없이 조회) */
@RestController
@RequiredArgsConstructor
@RequestMapping("/api/statistics")
public class StatisticsController {

    private final SafetyDataService safetyDataService;

    /**
     * sido가 없으면 시도 목록, 있으면 그 시도의 시군구 목록.
     * order=safest(기본) | riskiest
     */
    @GetMapping("/safety")
    public ResponseEntity<Map<String, Object>> getSafetyStatistics(
            @RequestParam(required = false) String sido,
            @RequestParam(defaultValue = "safest") String order,
            @RequestParam(defaultValue = "6") int limit
    ) {
        List<DistrictSafety> list = safetyDataService.list(sido, !"riskiest".equalsIgnoreCase(order), limit);
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("sources", safetyDataService.sources());
        body.put("method", safetyDataService.method());
        body.put("districts", list.stream().map(d -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("district", d.displayName());
            m.put("sido", d.sido());
            m.put("sigungu", d.sigungu());
            m.put("safetyScore", d.safetyScore());
            m.put("level", d.level());
            m.put("crimeGrade", d.crimeGrade());
            m.put("lifeSafetyGrade", d.lifeSafetyGrade());
            m.put("trafficGrade", d.trafficGrade());
            m.put("fireGrade", d.fireGrade());
            m.put("crimesPer10k", d.crimesPer10k());
            m.put("crimeLevel", d.crimeLevel());
            m.put("population", d.population());
            return m;
        }).toList());
        return ResponseEntity.ok(body);
    }

    /** 주소 하나의 안전도 */
    @GetMapping("/safety/lookup")
    public ResponseEntity<RoomSafety> lookup(@RequestParam String address) {
        if (address.length() > 200) return ResponseEntity.badRequest().build();
        return safetyDataService.roomSafety(address)
                .map(ResponseEntity::ok)
                .orElseGet(() -> ResponseEntity.noContent().build());
    }
}
