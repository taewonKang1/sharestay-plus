package com.example.sharestay.security;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * 키(보통 IP)마다 정해진 시간 창 안에서 허용 횟수를 센다.
 * 키 수에 상한이 있어서, 키를 바꿔 가며 보내는 요청으로 메모리가 끝없이 커지지 않는다.
 * 상한을 넘으면 창이 끝난 키부터 지우고, 그래도 넘치면 새 키는 막는다 (기존 제한이 풀리지 않도록 전체를 비우지 않는다).
 */
public class IpRateLimiter {

    private final long windowMs;
    private final int limit;
    private final int maxKeys;
    /** 키 → [창 시작(ms), 횟수] */
    private final Map<String, long[]> counts = new ConcurrentHashMap<>();

    public IpRateLimiter(long windowMs, int limit, int maxKeys) {
        this.windowMs = windowMs;
        this.limit = limit;
        this.maxKeys = maxKeys;
    }

    /** 한 번 센다. 허용 범위 안이면 true */
    public boolean tryAcquire(String key) {
        if (key == null) key = "unknown";
        long now = System.currentTimeMillis();
        if (counts.size() >= maxKeys && !counts.containsKey(key)) {
            counts.entrySet().removeIf(e -> now - e.getValue()[0] >= windowMs);
            if (counts.size() >= maxKeys) return false;
        }
        long[] c = counts.compute(key, (k, v) -> v == null || now - v[0] >= windowMs
                ? new long[]{now, 1} : new long[]{v[0], v[1] + 1});
        return c[1] <= limit;
    }

    int size() {
        return counts.size();
    }
}
