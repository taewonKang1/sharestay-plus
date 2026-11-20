package com.example.sharestay.ai;

import com.anthropic.core.JsonValue;
import com.anthropic.models.messages.Tool;
import jakarta.persistence.EntityManager;
import jakarta.persistence.TypedQuery;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Component;

/**
 * 운영진 AI 비서용 관리자 데이터 조회 도구 (읽기 전용).
 * 회원·방·입주 신청·문의·후기·룸메이트 글·정지 이력을 조건으로 찾아 본다. 비밀번호·전화번호는 내보내지 않는다.
 */
@Component
public class AdminDataTool {

    public static final String NAME = "admin_data";
    static final List<String> DATASETS = List.of("users", "rooms", "applications", "inquiries", "reviews", "roommate_posts", "bans");

    private final EntityManager em;

    public AdminDataTool(EntityManager em) {
        this.em = em;
    }

    public Tool definition() {
        Map<String, Object> p = new LinkedHashMap<>();
        p.put("dataset", Map.of("type", "string", "enum", DATASETS, "description",
                "users=회원, rooms=방, applications=입주 신청, inquiries=고객 문의, reviews=후기, roommate_posts=룸메이트 글, bans=정지 이력"));
        p.put("query", Map.of("type", "string", "description", "찾을 말 (회원 닉네임·이메일·회원번호, 방 제목·주소·코드, 글 제목·내용 등)"));
        p.put("status", Map.of("type", "string", "description",
                "상태 거르기. applications: PENDING/ACCEPTED/REJECTED/CANCELLED, inquiries: UNANSWERED/ANSWERED, roommate_posts: OPEN/CLOSED, "
                        + "users: GUEST/HOST/ADMIN(권한), rooms: VERIFIED/SUSPECT(중복 사진 의심), bans: ACTIVE"));
        p.put("days", Map.of("type", "integer", "description", "최근 며칠 안에 만들어진 것만 (예: 7)"));
        p.put("limit", Map.of("type", "integer", "description", "가져올 개수 1~100 (기본 20)"));
        Tool.InputSchema.Properties.Builder props = Tool.InputSchema.Properties.builder();
        p.forEach((k, v) -> props.putAdditionalProperty(k, JsonValue.from(v)));
        return Tool.builder()
                .name(NAME)
                .description("ShareStay+ 관리자 데이터(읽기 전용)를 조회한다: 회원, 방, 입주 신청, 고객 문의, 후기, 룸메이트 글, 정지 이력. "
                        + "전체 개수(total)와 최신순 목록을 돌려준다. 운영 현황·특정 회원/방 확인·문의 정리·보고서 작성에 쓴다. 숫자를 지어내지 말고 이 도구로 확인한다.")
                .inputSchema(Tool.InputSchema.builder().properties(props.build()).required(List.of("dataset")).build())
                .build();
    }

    public Map<String, Object> run(Map<String, Object> in) {
        String ds = str(in.get("dataset"));
        if (!DATASETS.contains(ds)) throw new IllegalArgumentException("dataset 은 " + DATASETS + " 중 하나");
        String q = str(in.get("query")).toLowerCase();
        String st = str(in.get("status")).toUpperCase();
        int days = num(in.get("days"), 0, 0, 3650);
        int limit = num(in.get("limit"), 20, 1, 100);
        LocalDateTime since = days > 0 ? LocalDateTime.now().minusDays(days) : null;
        String like = "%" + q + "%";

        String from, select, order;
        String[] cols;
        List<String> where = new ArrayList<>();
        switch (ds) {
            case "users" -> {
                from = "from User x";
                select = "x.id, x.memberCode, x.nickname, x.username, x.role, x.loginType, x.signupDate, x.identityVerified, x.demoAccount";
                cols = new String[]{"id", "memberCode", "nickname", "email", "role", "loginType", "signupDate", "identityVerified", "demoAccount"};
                if (!q.isEmpty()) where.add("(lower(x.nickname) like :q or lower(x.username) like :q or lower(x.memberCode) like :q)");
                if (!st.isEmpty()) where.add("upper(x.role) like :st");
                order = "x.id desc";
            }
            case "rooms" -> {
                from = "from Room x left join x.host h left join h.user hu";
                select = "x.code, x.title, x.address, x.type, x.rentPrice, x.deposit, x.verified, x.duplicatePhotoSuspect, hu.nickname, x.createdAt";
                cols = new String[]{"code", "title", "address", "type", "rentPrice", "deposit", "verified", "duplicatePhotoSuspect", "host", "createdAt"};
                if (!q.isEmpty()) where.add("(lower(x.title) like :q or lower(x.address) like :q or lower(x.code) like :q)");
                if ("VERIFIED".equals(st)) where.add("x.verified = true");
                if ("SUSPECT".equals(st)) where.add("x.duplicatePhotoSuspect = true");
                if (since != null) where.add("x.createdAt >= :since");
                order = "x.id desc";
            }
            case "applications" -> {
                from = "from RoommateApplication x";
                select = "x.id, x.room.code, x.room.title, x.applicant.nickname, x.status, x.moveInDate, x.message, x.createdAt";
                cols = new String[]{"id", "roomCode", "roomTitle", "applicant", "status", "moveInDate", "message", "createdAt"};
                if (!q.isEmpty()) where.add("(lower(x.room.title) like :q or lower(x.applicant.nickname) like :q or lower(x.message) like :q)");
                if (!st.isEmpty()) where.add("upper(x.status) = :stx");
                if (since != null) where.add("x.createdAt >= :since");
                order = "x.createdAt desc";
            }
            case "inquiries" -> {
                from = "from SupportInquiry x";
                select = "x.id, x.category, x.title, x.content, x.name, x.answer, x.answeredAt, x.createdAt";
                cols = new String[]{"id", "category", "title", "content", "name", "answer", "answeredAt", "createdAt"};
                if (!q.isEmpty()) where.add("(lower(x.title) like :q or lower(x.content) like :q or lower(x.name) like :q)");
                if ("UNANSWERED".equals(st)) where.add("x.answeredAt is null");
                if ("ANSWERED".equals(st)) where.add("x.answeredAt is not null");
                if (since != null) where.add("x.createdAt >= :since");
                order = "x.createdAt desc";
            }
            case "reviews" -> {
                from = "from RoomReview x";
                select = "x.id, x.room.code, x.room.title, x.author.nickname, x.rating, x.content, x.createdAt";
                cols = new String[]{"id", "roomCode", "roomTitle", "author", "rating", "content", "createdAt"};
                if (!q.isEmpty()) where.add("(lower(x.content) like :q or lower(x.room.title) like :q or lower(x.author.nickname) like :q)");
                if (since != null) where.add("x.createdAt >= :since");
                order = "x.createdAt desc";
            }
            case "roommate_posts" -> {
                from = "from RoommatePost x";
                select = "x.code, x.kind, x.title, x.regions, x.budgetMin, x.budgetMax, x.status, x.author.nickname, x.createdAt";
                cols = new String[]{"code", "kind", "title", "regions", "budgetMin", "budgetMax", "status", "author", "createdAt"};
                if (!q.isEmpty()) where.add("(lower(x.title) like :q or lower(x.intro) like :q or lower(x.regions) like :q)");
                if (!st.isEmpty()) where.add("upper(x.status) = :stx");
                if (since != null) where.add("x.createdAt >= :since");
                order = "x.createdAt desc";
            }
            default -> {
                from = "from Ban x";
                select = "x.id, x.user.nickname, x.user.memberCode, x.reason, x.memo, x.bannedAt, x.endDate, x.isActive";
                cols = new String[]{"id", "nickname", "memberCode", "reason", "memo", "bannedAt", "endDate", "active"};
                if (!q.isEmpty()) where.add("(lower(x.user.nickname) like :q or lower(x.reason) like :q)");
                if ("ACTIVE".equals(st)) where.add("x.isActive = true");
                if (since != null) where.add("x.bannedAt >= :since");
                order = "x.id desc";
            }
        }
        String w = where.isEmpty() ? "" : " where " + String.join(" and ", where);
        TypedQuery<Long> cq = em.createQuery("select count(x) " + from + w, Long.class);
        TypedQuery<Object[]> lq = em.createQuery("select " + select + " " + from + w + " order by " + order, Object[].class);
        for (TypedQuery<?> t : List.of(cq, lq)) {
            if (w.contains(":q")) t.setParameter("q", like);
            if (w.contains(":st ")) t.setParameter("st", "%" + st + "%");
            if (w.contains(":stx")) t.setParameter("stx", st);
            if (w.contains(":since")) t.setParameter("since", since);
        }
        List<Map<String, Object>> rows = new ArrayList<>();
        for (Object[] r : lq.setMaxResults(limit).getResultList()) {
            Map<String, Object> m = new LinkedHashMap<>();
            for (int i = 0; i < cols.length && i < r.length; i++) {
                Object v = r[i];
                if (v instanceof String s && s.length() > 300) v = s.substring(0, 300) + "…";
                m.put(cols[i], v == null ? null : (v instanceof Number || v instanceof Boolean) ? v : String.valueOf(v));
            }
            if (m.containsKey("code") && "rooms".equals(ds)) m.put("link", "/rooms/" + m.get("code"));
            if (m.containsKey("code") && "roommate_posts".equals(ds)) m.put("link", "/roommates/" + m.get("code"));
            rows.add(m);
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("dataset", ds);
        out.put("total", cq.getSingleResult());
        out.put("shown", rows.size());
        out.put("rows", rows);
        out.put("note", "시연용 더미 데이터 포함");
        return out;
    }

    private static String str(Object o) {
        return o == null ? "" : String.valueOf(o).trim();
    }

    private static int num(Object o, int def, int min, int max) {
        try {
            int v = o == null ? def : (int) Math.round(Double.parseDouble(String.valueOf(o)));
            return Math.max(min, Math.min(max, v));
        } catch (NumberFormatException e) {
            return def;
        }
    }
}
