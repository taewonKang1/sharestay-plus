package com.example.sharestay.ai;

import com.anthropic.core.JsonValue;
import com.anthropic.models.messages.Tool;
import com.example.sharestay.entity.Room;
import jakarta.persistence.EntityManager;
import jakarta.persistence.TypedQuery;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** AI가 쓰는 도구: 사이트의 실제 방 목록에서 조건으로 찾기 */
@Component
@RequiredArgsConstructor
public class RoomSearchTool {

    public static final String NAME = "search_rooms";
    private final EntityManager em;
    private final com.example.sharestay.moderation.PersonalFilterService personalFilter;

    public Tool definition() {
        Map<String, Object> p = new LinkedHashMap<>();
        p.put("keyword", Map.of("type", "string", "description", "제목·주소·설명에서 찾을 말 (예: 신축, 채광, 역세권)"));
        p.put("region", Map.of("type", "string", "description", "지역 이름 하나 (예: 마포구, 서울, 부산, 서교동). 주소에 포함된 글자로 찾는다"));
        p.put("station", Map.of("type", "string", "description", "가까운 지하철역 이름 (예: 강남역, 홍대입구)"));
        p.put("maxWalkMinutes", Map.of("type", "integer", "description", "가까운 역까지 도보 몇 분 이내"));
        p.put("minRent", Map.of("type", "integer", "description", "최소 월세(원)"));
        p.put("maxRent", Map.of("type", "integer", "description", "최대 월세(원). '50만원 이하'면 500000"));
        p.put("maxDeposit", Map.of("type", "integer", "description", "최대 보증금(원)"));
        p.put("type", Map.of("type", "string", "enum", List.of("원룸", "투룸", "오피스텔", "아파트", "쉐어하우스")));
        p.put("preferredGender", Map.of("type", "string", "enum", List.of("MALE", "FEMALE"), "description", "여성 전용·남성 전용을 원할 때"));
        p.put("maintenanceIncluded", Map.of("type", "boolean", "description", "관리비가 월세에 포함된 방만"));
        p.put("maxMinStayMonths", Map.of("type", "integer", "description", "최소 거주 기간이 이 개월 이하인 방 (단기 거주)"));
        p.put("options", Map.of("type", "array", "items", Map.of("type", "string"),
                "description", "꼭 있어야 하는 옵션 (에어컨, 냉장고, 세탁기, 인터넷, 와이파이, 엘리베이터, TV, 침대, 책상, 보안시설, 주차장, 헬스장, 베란다, 반려동물 가능)"));
        p.put("sort", Map.of("type", "string", "enum", List.of("price_asc", "price_desc", "recent", "station"), "description", "정렬 (기본 recent)"));
        p.put("limit", Map.of("type", "integer", "description", "가져올 개수 1~10 (기본 5)"));
        Tool.InputSchema.Properties.Builder props = Tool.InputSchema.Properties.builder();
        p.forEach((k, v) -> props.putAdditionalProperty(k, JsonValue.from(v)));
        return Tool.builder()
                .name(NAME)
                .description("ShareStay+에 등록된 방을 조건으로 검색한다. 이용자가 방을 찾아 달라고 하거나 조건(지역, 가격, 역, 옵션 등)에 맞는 방을 물으면 사용한다. "
                        + "조건에 맞는 방 목록(코드, 제목, 주소, 월세, 보증금, 관리비, 가까운 역, 옵션, 링크)과 전체 개수를 돌려준다. "
                        + "결과가 0개면 조건을 하나씩 넓혀 다시 검색할 수 있다.")
                .inputSchema(Tool.InputSchema.builder().properties(props.build()).build())
                .build();
    }

    @Transactional(readOnly = true)
    public Map<String, Object> run(Map<String, Object> in) {
        // 운영진이 가린 방 제외, 로그인 회원이 숨긴 방·차단한 사용자의 방 제외
        StringBuilder where = new StringBuilder(" from Room r where r.rentPrice >= 10000 and (r.hidden is null or r.hidden = false)");
        Map<String, Object> params = new LinkedHashMap<>();
        java.util.Set<Long> excluded = personalFilter.excludedRoomIds();
        if (!excluded.isEmpty()) {
            where.append(" and r.id not in :excluded");
            params.put("excluded", excluded);
        }
        String keyword = str(in.get("keyword"));
        if (keyword != null) {
            where.append(" and (lower(r.title) like :kw or lower(r.address) like :kw or lower(r.description) like :kw)");
            params.put("kw", "%" + keyword.toLowerCase() + "%");
        }
        String region = str(in.get("region"));
        if (region != null) {
            where.append(" and (r.address like :region or r.region like :region)");
            params.put("region", "%" + region + "%");
        }
        String station = str(in.get("station"));
        if (station != null) {
            where.append(" and r.nearestStation like :station");
            params.put("station", "%" + station.replace("역", "") + "%");
        }
        Integer walk = num(in.get("maxWalkMinutes"));
        if (walk != null) {
            where.append(" and r.stationDistanceM is not null and r.stationDistanceM <= :dist");
            params.put("dist", walk * 67);
        }
        Integer minRent = num(in.get("minRent"));
        if (minRent != null) { where.append(" and r.rentPrice >= :minRent"); params.put("minRent", (double) minRent); }
        Integer maxRent = num(in.get("maxRent"));
        if (maxRent != null) { where.append(" and r.rentPrice <= :maxRent"); params.put("maxRent", (double) maxRent); }
        Integer maxDeposit = num(in.get("maxDeposit"));
        if (maxDeposit != null) { where.append(" and r.deposit <= :maxDep"); params.put("maxDep", maxDeposit); }
        String type = str(in.get("type"));
        if (type != null) { where.append(" and r.type = :type"); params.put("type", type); }
        String gender = str(in.get("preferredGender"));
        if (gender != null) { where.append(" and r.preferredGender = :gender"); params.put("gender", gender); }
        if (Boolean.TRUE.equals(in.get("maintenanceIncluded"))) where.append(" and r.maintenanceIncluded = true");
        Integer stay = num(in.get("maxMinStayMonths"));
        if (stay != null) { where.append(" and (r.minStayMonths is null or r.minStayMonths <= :stay)"); params.put("stay", stay); }
        if (in.get("options") instanceof List<?> opts) {
            int i = 0;
            for (Object o : opts) {
                String opt = str(o);
                if (opt == null || i >= 6) continue;
                where.append(" and r.options like :opt").append(i);
                params.put("opt" + i, "%" + opt + "%");
                i++;
            }
        }
        String order = switch (String.valueOf(in.getOrDefault("sort", "recent"))) {
            case "price_asc" -> " order by r.rentPrice asc";
            case "price_desc" -> " order by r.rentPrice desc";
            case "station" -> " order by case when r.stationDistanceM is null then 1 else 0 end, r.stationDistanceM asc";
            default -> " order by r.id desc";
        };
        Integer limitIn = num(in.get("limit"));
        int limit = Math.max(1, Math.min(10, limitIn == null ? 5 : limitIn));

        TypedQuery<Long> cq = em.createQuery("select count(r)" + where, Long.class);
        TypedQuery<Room> q = em.createQuery("select r" + where + order, Room.class);
        params.forEach((k, v) -> { cq.setParameter(k, v); q.setParameter(k, v); });
        long total = cq.getSingleResult();
        List<Map<String, Object>> rooms = new ArrayList<>();
        for (Room r : q.setMaxResults(limit).getResultList()) {
            Map<String, Object> m = new LinkedHashMap<>();
            String code = r.getCode() != null ? r.getCode() : String.valueOf(r.getId());
            m.put("code", code);
            m.put("link", "/rooms/" + code);
            m.put("title", r.getTitle());
            m.put("address", r.getAddress());
            m.put("type", r.getType());
            m.put("rent", Math.round(r.getRentPrice()));
            m.put("deposit", r.getDeposit());
            m.put("maintenance", Boolean.TRUE.equals(r.getMaintenanceIncluded()) ? "월세 포함" : r.getMaintenanceFee() == null ? "정보 없음" : r.getMaintenanceFee() + "원");
            boolean hasStation = r.getNearestStation() != null && !"-".equals(r.getNearestStation());
            m.put("station", hasStation ? r.getNearestStation() + " 도보 약 " + Math.max(1, (int) Math.ceil((r.getStationDistanceM() == null ? 0 : r.getStationDistanceM()) / 67.0)) + "분" : "정보 없음");
            m.put("minStayMonths", r.getMinStayMonths());
            m.put("preferredGender", r.getPreferredGender());
            m.put("options", r.getOptions() == null ? "" : (r.getOptions().length() > 80 ? r.getOptions().substring(0, 80) : r.getOptions()));
            rooms.add(m);
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("total", total);
        out.put("shown", rooms.size());
        out.put("rooms", rooms);
        out.put("note", "시연용 더미 데이터입니다. 링크는 /rooms/코드 형식으로 안내하세요.");
        return out;
    }

    private static String str(Object o) {
        if (o == null) return null;
        String s = String.valueOf(o).trim();
        return s.isEmpty() || s.length() > 40 ? (s.isEmpty() ? null : s.substring(0, 40)) : s;
    }

    private static Integer num(Object o) {
        if (o instanceof Number n) return n.intValue();
        try {
            return o == null ? null : (int) Double.parseDouble(String.valueOf(o).replace(",", ""));
        } catch (NumberFormatException e) {
            return null;
        }
    }
}
