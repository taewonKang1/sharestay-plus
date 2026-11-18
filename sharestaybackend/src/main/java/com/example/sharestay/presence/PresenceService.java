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
        out.put("onlineCount", online);
        out.put("windowSeconds", ONLINE_WINDOW.toSeconds());
        out.put("serverTime", now.toString());
        Map<String, String> last = new LinkedHashMap<>();
        seen.forEach((k, v) -> last.put(k, v.toString()));
        out.put("lastSeen", last);
        return out;
    }
}
