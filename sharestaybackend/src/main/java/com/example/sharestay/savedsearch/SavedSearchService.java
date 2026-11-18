package com.example.sharestay.savedsearch;

import com.example.sharestay.dto.RoomResponse;
import com.example.sharestay.entity.User;
import com.example.sharestay.service.CurrentUserService;
import com.example.sharestay.service.RoomService;
import java.time.LocalDateTime;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 저장한 검색 조건과 새 방 개수.
 * 새 방 개수는 사용자가 화면을 열 때만 계산한다 (스케줄러 없음, 검색 결과는 방 목록 캐시를 재사용).
 */
@Service
@RequiredArgsConstructor
public class SavedSearchService {

    static final int MAX_PER_USER = 5;

    private final SavedSearchRepository repository;
    private final CurrentUserService currentUser;
    private final RoomService roomService;

    public record SaveRequest(String name, String region, String district, String type,
                              Double minPrice, Double maxPrice, String keyword, List<String> facilities) {}

    @Transactional(readOnly = true)
    public List<Map<String, Object>> list() {
        User me = currentUser.require();
        return repository.findByUserIdOrderByIdDesc(me.getId()).stream().map(this::toView).toList();
    }

    @Transactional
    public Map<String, Object> create(SaveRequest req) {
        User me = currentUser.require();
        if (repository.countByUserId(me.getId()) >= MAX_PER_USER) {
            throw new IllegalArgumentException("검색 조건은 최대 " + MAX_PER_USER + "개까지 저장할 수 있어요. 안 쓰는 조건을 지워 주세요.");
        }
        SavedSearch s = new SavedSearch();
        s.setUser(me);
        s.setRegion(blankToNull(req.region(), 50));
        s.setDistrict(blankToNull(req.district(), 50));
        s.setType(blankToNull(req.type(), 30));
        s.setMinPrice(req.minPrice());
        s.setMaxPrice(req.maxPrice());
        s.setKeyword(blankToNull(req.keyword(), 100));
        List<String> fac = req.facilities() == null ? List.of()
                : req.facilities().stream().filter(f -> f != null && !f.isBlank()).map(String::trim).distinct().limit(10).toList();
        s.setFacilities(fac.isEmpty() ? null : String.join(",", fac));
        String name = blankToNull(req.name(), 60);
        s.setName(name != null ? name : defaultName(s));
        s.setLastSeenRoomId(maxId(matches(s)));
        s.setCreatedAt(LocalDateTime.now());
        return toView(repository.save(s));
    }

    @Transactional
    public void delete(Long id) {
        repository.delete(owned(id));
    }

    /** 결과를 확인했으니 지금까지 올라온 방은 '새 방'에서 뺀다 */
    @Transactional
    public Map<String, Object> markSeen(Long id) {
        SavedSearch s = owned(id);
        s.setLastSeenRoomId(maxId(matches(s)));
        return toView(s);
    }

    /** 헤더 알림용: 전체 새 방 수 */
    @Transactional(readOnly = true)
    public Map<String, Object> summary() {
        User me = currentUser.require();
        long total = 0;
        for (SavedSearch s : repository.findByUserIdOrderByIdDesc(me.getId())) total += newCount(s);
        return Map.of("newRooms", total);
    }

    private SavedSearch owned(Long id) {
        User me = currentUser.require();
        SavedSearch s = repository.findById(id)
                .orElseThrow(() -> new jakarta.persistence.EntityNotFoundException("저장한 검색을 찾을 수 없습니다."));
        if (!s.getUser().getId().equals(me.getId())) {
            throw new org.springframework.security.access.AccessDeniedException("본인 검색만 바꿀 수 있습니다.");
        }
        return s;
    }

    private List<RoomResponse> matches(SavedSearch s) {
        List<String> fac = s.getFacilities() == null ? List.of() : Arrays.asList(s.getFacilities().split(","));
        String option = fac.size() == 1 ? fac.get(0) : null;
        return roomService.searchRooms(s.getRegion(), s.getDistrict(), s.getType(), s.getMinPrice(), s.getMaxPrice(), option, s.getKeyword())
                .stream()
                .filter(r -> fac.isEmpty() || (r.getOptions() != null && r.getOptions().containsAll(fac)))
                .toList();
    }

    private long newCount(SavedSearch s) {
        long seen = s.getLastSeenRoomId() == null ? 0 : s.getLastSeenRoomId();
        return matches(s).stream().filter(r -> r.getId() != null && r.getId() > seen).count();
    }

    private static Long maxId(List<RoomResponse> rooms) {
        return rooms.stream().map(RoomResponse::getId).filter(java.util.Objects::nonNull).max(Long::compare).orElse(0L);
    }

    private Map<String, Object> toView(SavedSearch s) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", s.getId());
        m.put("name", s.getName());
        m.put("region", s.getRegion());
        m.put("district", s.getDistrict());
        m.put("type", s.getType());
        m.put("minPrice", s.getMinPrice());
        m.put("maxPrice", s.getMaxPrice());
        m.put("keyword", s.getKeyword());
        m.put("facilities", s.getFacilities() == null ? List.of() : Arrays.asList(s.getFacilities().split(",")));
        m.put("newCount", newCount(s));
        m.put("createdAt", s.getCreatedAt());
        return m;
    }

    private static String defaultName(SavedSearch s) {
        StringBuilder b = new StringBuilder();
        for (String part : new String[]{s.getRegion(), s.getDistrict(), s.getType(), s.getKeyword()}) {
            if (part != null) b.append(b.isEmpty() ? "" : " · ").append(part);
        }
        if (s.getMaxPrice() != null) {
            b.append(b.isEmpty() ? "" : " · ").append("월 ").append(Math.round(s.getMaxPrice() / 10000)).append("만원 이하");
        }
        String v = b.isEmpty() ? "전체 방" : b.toString();
        return v.length() > 60 ? v.substring(0, 60) : v;
    }

    private static String blankToNull(String v, int max) {
        if (v == null || v.isBlank()) return null;
        String t = v.trim();
        return t.length() > max ? t.substring(0, max) : t;
    }
}
