package com.example.sharestay.presence;

import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.stereotype.Service;

/**
 * 접속 중 표시: 로그인한 사용자가 API를 부를 때마다 마지막 활동 시각을 메모리에 적어 둔다.
 * 3분 안에 활동이 있으면 '접속 중'. (서버 1대 기준, 재시작하면 비워진다)
 */
@Service
public class PresenceService {

    public static final Duration ONLINE_WINDOW = Duration.ofMinutes(3);

    private final Map<String, Instant> lastSeen = new ConcurrentHashMap<>();
    /** username → 화면이 보내 준 접속 환경 (현재 페이지, 화면 크기, 시간대 등) */
    private final Map<String, Map<String, Object>> clientInfo = new ConcurrentHashMap<>();

    /** username → 최근 본 페이지 (최대 50개, 새것이 앞) */
    private final Map<String, java.util.Deque<Map<String, String>>> pageHistory = new ConcurrentHashMap<>();

    // ---------- 비회원 방문자 (브라우저마다 무작위 방문자 ID) ----------
    private final Map<String, Instant> visitorSeen = new ConcurrentHashMap<>();
    private final Map<String, Instant> visitorFirst = new ConcurrentHashMap<>();
    private final Map<String, Map<String, Object>> visitorInfo = new ConcurrentHashMap<>();
    private final Map<String, java.util.Deque<Map<String, String>>> visitorPages = new ConcurrentHashMap<>();

    public void visit(String vid, Map<String, Object> info) {
        if (vid == null || vid.isBlank()) return;
        Instant now = Instant.now();
        if (visitorSeen.size() >= MAX_VISITORS && !visitorSeen.containsKey(vid)) {
            pruneVisitors(Duration.ofHours(1));
            if (visitorSeen.size() >= MAX_VISITORS) evictOldestVisitors(MAX_VISITORS / 4);
        }
        visitorSeen.put(vid, now);
        visitorFirst.putIfAbsent(vid, now);
        Map<String, Object> m = new LinkedHashMap<>(info);
        m.put("updatedAt", now.toString());
        visitorInfo.put(vid, m);
        Object path = info.get("path");
        if (path != null) {
            java.util.Deque<Map<String, String>> h = visitorPages.computeIfAbsent(vid, k -> new java.util.concurrent.ConcurrentLinkedDeque<>());
            Map<String, String> top = h.peekFirst();
            if (top == null || !path.toString().equals(top.get("path"))) {
                Map<String, String> e = new LinkedHashMap<>();
                e.put("path", path.toString());
                if (info.get("title") != null) e.put("title", info.get("title").toString());
                e.put("at", now.toString());
                h.addFirst(e);
                while (h.size() > 30) h.pollLast();
            }
        }
    }

    /** 메모리에 두는 비회원 방문자 수 상한 (넘으면 오래된 방문자부터 뺀다) */
    static final int MAX_VISITORS = 20_000;

    public boolean knowsVisitor(String vid) {
        return vid != null && visitorSeen.containsKey(vid);
    }

    private void evictOldestVisitors(int n) {
        visitorSeen.entrySet().stream()
                .sorted(Map.Entry.comparingByValue())
                .limit(n)
                .map(Map.Entry::getKey)
                .toList()
                .forEach(this::forgetVisitor);
    }

    /** 로그인하면 방문자 기록은 회원 쪽으로 넘어가므로 지운다 */
    public void forgetVisitor(String vid) {
        if (vid == null) return;
        visitorSeen.remove(vid);
        visitorFirst.remove(vid);
        visitorInfo.remove(vid);
        visitorPages.remove(vid);
    }

    private void pruneVisitors(Duration keep) {
        Instant cut = Instant.now().minus(keep);
        visitorSeen.entrySet().removeIf(e -> e.getValue().isBefore(cut));
        visitorFirst.keySet().removeIf(k -> !visitorSeen.containsKey(k));
        visitorInfo.keySet().removeIf(k -> !visitorSeen.containsKey(k));
        visitorPages.keySet().removeIf(k -> !visitorSeen.containsKey(k));
    }

    public long guestOnlineCount() {
        Instant cut = Instant.now().minus(ONLINE_WINDOW);
        return visitorSeen.values().stream().filter(t -> t.isAfter(cut)).count();
    }

    /** 최근 하루 비회원 방문자 (최근 활동 순) */
    public java.util.List<Map<String, Object>> visitors(int limit) {
        pruneVisitors(Duration.ofDays(1));
        Instant cut = Instant.now().minus(ONLINE_WINDOW);
        return visitorSeen.entrySet().stream()
                .sorted(Map.Entry.<String, Instant>comparingByValue().reversed())
                .limit(limit)
                .map(e -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("visitorId", e.getKey().length() > 8 ? e.getKey().substring(0, 8) : e.getKey());
                    m.put("online", e.getValue().isAfter(cut));
                    m.put("lastSeenAt", e.getValue().toString());
                    Instant first = visitorFirst.get(e.getKey());
                    m.put("firstSeenAt", first == null ? null : first.toString());
                    m.put("client", visitorInfo.getOrDefault(e.getKey(), Map.of()));
                    java.util.Deque<Map<String, String>> h = visitorPages.get(e.getKey());
                    m.put("pages", h == null ? java.util.List.of() : java.util.List.copyOf(h));
                    return m;
                }).toList();
    }

    public void updateClient(String username, Map<String, Object> info) {
        if (username == null || username.isBlank()) return;
        Map<String, Object> m = new LinkedHashMap<>(info);
        String now = Instant.now().toString();
        m.put("updatedAt", now);
        clientInfo.put(username, m);
        Object path = info.get("path");
        if (path != null) {
            java.util.Deque<Map<String, String>> h = pageHistory.computeIfAbsent(username, k -> new java.util.concurrent.ConcurrentLinkedDeque<>());
            Map<String, String> top = h.peekFirst();
            if (top == null || !path.toString().equals(top.get("path"))) {
                Map<String, String> e = new LinkedHashMap<>();
                e.put("path", path.toString());
                if (info.get("title") != null) e.put("title", info.get("title").toString());
                e.put("at", now);
                h.addFirst(e);
                while (h.size() > 50) h.pollLast();
            }
        }
    }

    public java.util.List<Map<String, String>> pagesOf(String username) {
        java.util.Deque<Map<String, String>> h = pageHistory.get(username);
        return h == null ? java.util.List.of() : java.util.List.copyOf(h);
    }

    public Map<String, Object> clientOf(String username) {
        return clientInfo.get(username);
    }

    public Instant lastSeenOf(String username) {
        return lastSeen.get(username);
    }

    public boolean isOnline(String username) {
        Instant t = lastSeen.get(username);
        return t != null && t.isAfter(Instant.now().minus(ONLINE_WINDOW));
    }

    public void touch(String username) {
        if (username == null || username.isBlank() || "anonymousUser".equals(username)) return;
        lastSeen.put(username, Instant.now());
    }

    public void forget(String username) {
        if (username != null) {
            lastSeen.remove(username);
            clientInfo.remove(username);
            pageHistory.remove(username);
        }
    }

    /** username → 마지막 활동 시각 (최근 하루치) */
    public Map<String, Object> snapshot() {
        Instant now = Instant.now();
        lastSeen.entrySet().removeIf(e -> e.getValue().isBefore(now.minus(Duration.ofDays(1))));
        clientInfo.keySet().removeIf(k -> !lastSeen.containsKey(k));
        pageHistory.keySet().removeIf(k -> !lastSeen.containsKey(k));
        Map<String, Instant> seen = new LinkedHashMap<>(lastSeen);
        long online = seen.values().stream().filter(t -> t.isAfter(now.minus(ONLINE_WINDOW))).count();
        Map<String, Object> out = new LinkedHashMap<>();
        long guests = guestOnlineCount();
        out.put("onlineCount", online + guests);
        out.put("memberOnlineCount", online);
        out.put("guestOnlineCount", guests);
        out.put("windowSeconds", ONLINE_WINDOW.toSeconds());
        out.put("serverTime", now.toString());
        Map<String, String> last = new LinkedHashMap<>();
        seen.forEach((k, v) -> last.put(k, v.toString()));
        out.put("lastSeen", last);
        return out;
    }
}
