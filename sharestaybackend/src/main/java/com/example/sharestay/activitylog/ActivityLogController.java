package com.example.sharestay.activitylog;

import com.example.sharestay.adminsettings.RoleChangePinService;
import com.example.sharestay.entity.User;
import com.example.sharestay.loginlog.LoginRecordService;
import com.example.sharestay.service.CurrentUserService;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.persistence.EntityManager;
import jakarta.servlet.http.HttpServletRequest;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

/**
 * 검색·위치 기록.
 * - 누구나: POST /api/logs/search, /api/logs/location (화면이 보낸다. IP당 분당 60번까지)
 * - 관리자: GET /api/admin/logs/search, /api/admin/logs/location (관리자 비밀번호 잠금 해제 필요)
 */
@RestController
@RequiredArgsConstructor
public class ActivityLogController {

    private final EntityManager em;
    private final CurrentUserService currentUser;
    private final RoleChangePinService pinService;
    private final ObjectMapper json;
    private final Map<String, int[]> rate = new ConcurrentHashMap<>();

    public record SearchRequest(String page, String keyword, Map<String, Object> params, Integer resultCount, String visitorId) {}

    public record LocationRequest(String page, Double lat, Double lng, Double accuracy, String visitorId) {}

    @PostMapping("/api/logs/search")
    @Transactional
    public ResponseEntity<Void> search(@RequestBody SearchRequest req, HttpServletRequest http) {
        if (req == null || !allow(http)) return ResponseEntity.noContent().build();
        SearchLog l = new SearchLog();
        l.setUserId(currentUser.find().map(User::getId).orElse(null));
        l.setVisitorId(cut(req.visitorId(), 40));
        l.setPage(cut(req.page() == null ? "unknown" : req.page(), 30));
        l.setKeyword(cut(req.keyword(), 200));
        try {
            l.setParams(cut(req.params() == null ? null : json.writeValueAsString(req.params()), 2000));
        } catch (Exception ignored) {
            // 조건을 못 읽어도 기록은 남긴다
        }
        l.setResultCount(req.resultCount());
        l.setIp(cut(LoginRecordService.clientIp(http), 64));
        l.setUserAgent(cut(http.getHeader("User-Agent"), 200));
        l.setCreatedAt(Instant.now());
        em.persist(l);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/api/logs/location")
    @Transactional
    public ResponseEntity<Void> location(@RequestBody LocationRequest req, HttpServletRequest http) {
        if (req == null || req.lat() == null || req.lng() == null || !allow(http)) return ResponseEntity.noContent().build();
        if (Math.abs(req.lat()) > 90 || Math.abs(req.lng()) > 180) return ResponseEntity.badRequest().build();
        LocationLog l = new LocationLog();
        l.setUserId(currentUser.find().map(User::getId).orElse(null));
        l.setVisitorId(cut(req.visitorId(), 40));
        l.setPage(cut(req.page() == null ? "map" : req.page(), 30));
        l.setLat(Math.round(req.lat() * 1e4) / 1e4); // 약 10m 단위로만 저장
        l.setLng(Math.round(req.lng() * 1e4) / 1e4);
        l.setAccuracyM(req.accuracy() == null ? null : Math.min(100000, Math.max(0, req.accuracy())));
        l.setIp(cut(LoginRecordService.clientIp(http), 64));
        l.setCreatedAt(Instant.now());
        em.persist(l);
        return ResponseEntity.noContent().build();
    }

    // ---------------- 관리자 ----------------

    @GetMapping("/api/admin/logs/search")
    @PreAuthorize("hasRole('ADMIN')")
    @Transactional(readOnly = true)
    public Map<String, Object> adminSearch(@RequestParam(required = false) String q, @RequestParam(required = false) Long userId,
                                           @RequestParam(required = false) String page, @RequestParam(defaultValue = "30") int days,
                                           @RequestParam(required = false) String visitorId, @RequestParam(required = false) String who,
                                           @RequestParam(defaultValue = "200") int limit,
                                           @RequestHeader(value = "X-Admin-Unlock", required = false) String unlock) {
        pinService.requireUnlock(unlock);
        Instant since = Instant.now().minus(Math.max(1, Math.min(days, 3650)), ChronoUnit.DAYS);
        StringBuilder w = new StringBuilder(" where l.createdAt >= :since");
        if (q != null && !q.isBlank()) w.append(" and (lower(l.keyword) like :q or lower(l.params) like :q)");
        if (userId != null) w.append(" and l.userId = :uid");
        if (page != null && !page.isBlank()) w.append(" and l.page = :page");
        if (visitorId != null && !visitorId.isBlank()) w.append(" and l.visitorId = :vid");
        if ("member".equals(who)) w.append(" and l.userId is not null");
        if ("guest".equals(who)) w.append(" and l.userId is null");
        String from = " from SearchLog l left join User u on u.id = l.userId";
        var lq = em.createQuery("select l.id, l.createdAt, l.page, l.keyword, l.params, l.resultCount, l.userId, u.nickname, u.memberCode, l.visitorId, l.ip, l.userAgent"
                + from + w + " order by l.id desc", Object[].class);
        var cq = em.createQuery("select count(l)" + from + w, Long.class);
        var kq = em.createQuery("select l.keyword, count(l)" + from + w + " and l.keyword is not null and l.keyword <> '' group by l.keyword order by count(l) desc", Object[].class);
        for (var t : List.of(lq, cq, kq)) {
            t.setParameter("since", since);
            if (q != null && !q.isBlank()) t.setParameter("q", "%" + q.trim().toLowerCase() + "%");
            if (userId != null) t.setParameter("uid", userId);
            if (page != null && !page.isBlank()) t.setParameter("page", page.trim());
            if (visitorId != null && !visitorId.isBlank()) t.setParameter("vid", visitorId.trim());
        }
        List<Map<String, Object>> rows = new ArrayList<>();
        for (Object[] r : lq.setMaxResults(Math.max(1, Math.min(limit, 2000))).getResultList()) {
            rows.add(row(new String[]{"id", "createdAt", "page", "keyword", "params", "resultCount", "userId", "nickname", "memberCode", "visitorId", "ip", "userAgent"}, r));
        }
        List<Map<String, Object>> top = new ArrayList<>();
        for (Object[] r : kq.setMaxResults(20).getResultList()) top.add(Map.of("keyword", r[0], "count", r[1]));
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("total", cq.getSingleResult());
        out.put("topKeywords", top);
        out.put("rows", rows);
        return out;
    }

    @GetMapping("/api/admin/logs/location")
    @PreAuthorize("hasRole('ADMIN')")
    @Transactional(readOnly = true)
    public Map<String, Object> adminLocation(@RequestParam(required = false) Long userId, @RequestParam(defaultValue = "30") int days,
                                             @RequestParam(required = false) String visitorId, @RequestParam(required = false) String who,
                                             @RequestParam(defaultValue = "200") int limit,
                                             @RequestHeader(value = "X-Admin-Unlock", required = false) String unlock) {
        pinService.requireUnlock(unlock);
        Instant since = Instant.now().minus(Math.max(1, Math.min(days, 3650)), ChronoUnit.DAYS);
        String w = " where l.createdAt >= :since" + (userId != null ? " and l.userId = :uid" : "")
                + (visitorId != null && !visitorId.isBlank() ? " and l.visitorId = :vid" : "")
                + ("member".equals(who) ? " and l.userId is not null" : "guest".equals(who) ? " and l.userId is null" : "");
        String from = " from LocationLog l left join User u on u.id = l.userId";
        var lq = em.createQuery("select l.id, l.createdAt, l.page, l.lat, l.lng, l.accuracyM, l.userId, u.nickname, u.memberCode, l.visitorId, l.ip"
                + from + w + " order by l.id desc", Object[].class);
        var cq = em.createQuery("select count(l)" + from + w, Long.class);
        for (var t : List.of(lq, cq)) {
            t.setParameter("since", since);
            if (userId != null) t.setParameter("uid", userId);
            if (visitorId != null && !visitorId.isBlank()) t.setParameter("vid", visitorId.trim());
        }
        List<Map<String, Object>> rows = new ArrayList<>();
        for (Object[] r : lq.setMaxResults(Math.max(1, Math.min(limit, 2000))).getResultList()) {
            rows.add(row(new String[]{"id", "createdAt", "page", "lat", "lng", "accuracyM", "userId", "nickname", "memberCode", "visitorId", "ip"}, r));
        }
        return Map.of("total", cq.getSingleResult(), "rows", rows);
    }

    /** 관리자: 방문자 목록 (비회원 포함). who=guest 면 로그인한 적 없는 방문자만 */
    @GetMapping("/api/admin/logs/visitors")
    @PreAuthorize("hasRole('ADMIN')")
    @Transactional(readOnly = true)
    public Map<String, Object> adminVisitors(@RequestParam(required = false) String q, @RequestParam(required = false) String who,
                                             @RequestParam(defaultValue = "30") int days, @RequestParam(defaultValue = "200") int limit,
                                             @RequestHeader(value = "X-Admin-Unlock", required = false) String unlock) {
        pinService.requireUnlock(unlock);
        Instant since = Instant.now().minus(Math.max(1, Math.min(days, 3650)), ChronoUnit.DAYS);
        StringBuilder w = new StringBuilder(" where v.lastSeen >= :since");
        if ("guest".equals(who)) w.append(" and v.linkedUserId is null");
        if ("member".equals(who)) w.append(" and v.linkedUserId is not null");
        if (q != null && !q.isBlank()) w.append(" and (lower(v.visitorId) like :q or lower(v.ip) like :q or lower(v.deviceName) like :q or lower(v.referrer) like :q or lower(v.utm) like :q or lower(v.lastPath) like :q)");
        String from = " from Visitor v left join User u on u.id = v.linkedUserId";
        var lq = em.createQuery("select v.visitorId, v.firstSeen, v.lastSeen, v.pageViews, v.ip, v.country, v.browser, v.os, v.deviceName, v.screen,"
                + " v.language, v.timezone, v.network, v.referrer, v.landing, v.utm, v.lastPath, v.linkedUserId, u.nickname, u.memberCode,"
                + " (select count(s) from SearchLog s where s.visitorId = v.visitorId), (select count(l) from LocationLog l where l.visitorId = v.visitorId)"
                + from + w + " order by v.lastSeen desc", Object[].class);
        var cq = em.createQuery("select count(v)" + from + w, Long.class);
        for (var t : List.of(lq, cq)) {
            t.setParameter("since", since);
            if (q != null && !q.isBlank()) t.setParameter("q", "%" + q.trim().toLowerCase() + "%");
        }
        String[] names = {"visitorId", "firstSeen", "lastSeen", "pageViews", "ip", "country", "browser", "os", "deviceName", "screen",
                "language", "timezone", "network", "referrer", "landing", "utm", "lastPath", "userId", "nickname", "memberCode", "searches", "locations"};
        List<Map<String, Object>> rows = new ArrayList<>();
        for (Object[] r : lq.setMaxResults(Math.max(1, Math.min(limit, 1000))).getResultList()) rows.add(row(names, r));
        return Map.of("total", cq.getSingleResult(), "rows", rows);
    }

    /** 관리자: 방문자 한 명의 화면 이동 기록 */
    @GetMapping("/api/admin/logs/visitors/{visitorId}/pages")
    @PreAuthorize("hasRole('ADMIN')")
    @Transactional(readOnly = true)
    public List<Map<String, Object>> adminVisitorPages(@PathVariable String visitorId,
                                                       @RequestHeader(value = "X-Admin-Unlock", required = false) String unlock) {
        pinService.requireUnlock(unlock);
        List<Map<String, Object>> out = new ArrayList<>();
        for (Object[] r : em.createQuery("select p.createdAt, p.path, p.title, p.userId from VisitorPageView p where p.visitorId = :vid order by p.id desc", Object[].class)
                .setParameter("vid", visitorId).setMaxResults(300).getResultList()) {
            out.add(row(new String[]{"createdAt", "path", "title", "userId"}, r));
        }
        return out;
    }

    private static Map<String, Object> row(String[] names, Object[] r) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (int i = 0; i < names.length && i < r.length; i++) m.put(names[i], r[i]);
        return m;
    }

    /** IP당 1분에 60번까지만 기록 */
    private boolean allow(HttpServletRequest http) {
        long minute = System.currentTimeMillis() / 60_000;
        String key = LoginRecordService.clientIp(http);
        if (rate.size() > 50_000) rate.clear();
        int[] c = rate.compute(key, (k, v) -> v == null || v[0] != (int) minute ? new int[]{(int) minute, 1} : new int[]{v[0], v[1] + 1});
        return c[1] <= 60;
    }

    private static String cut(String s, int n) {
        if (s == null) return null;
        String t = s.trim();
        return t.isEmpty() ? null : t.length() > n ? t.substring(0, n) : t;
    }
}
