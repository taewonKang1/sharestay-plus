package com.example.sharestay.service;

import com.example.sharestay.dto.RoomResponse;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Supplier;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * 방 목록·검색 결과를 60초 동안 메모리에 보관한다.
 * 목록 한 번에 방 2천여 개를 DB에서 읽어 2초가량 걸리므로, 무료 DB 사용량과 응답 시간을 줄인다.
 * 방을 등록·수정·삭제하면 바로(그리고 커밋 후 한 번 더) 비운다. 서버가 한 대라 메모리 캐시로 충분하다.
 */
@Component
public class RoomListCache {

    static final long TTL_MS = 60_000;
    static final int MAX_KEYS = 200;
    /** 캐시에 담는 방 수 합계 상한 (검색 조건만 바꾼 요청으로 전체 목록이 수백 벌 쌓이는 것 방지) */
    static final int MAX_TOTAL_ROOMS = 12_000;

    private record Entry(List<RoomResponse> value, long expiresAt) {}

    private final Map<String, Entry> entries = new ConcurrentHashMap<>();
    /** 방 데이터가 바뀔 때마다 1씩 오른다. 다른 캐시(지도)가 자기 내용이 낡았는지 알 수 있게 한다 */
    private final java.util.concurrent.atomic.AtomicLong version = new java.util.concurrent.atomic.AtomicLong();

    public long version() {
        return version.get();
    }

    public List<RoomResponse> get(String key, Supplier<List<RoomResponse>> loader) {
        long now = System.currentTimeMillis();
        Entry e = entries.get(key);
        if (e != null && e.expiresAt() > now) return e.value();
        List<RoomResponse> value = List.copyOf(loader.get());
        if (entries.size() >= MAX_KEYS || totalRooms() + value.size() > MAX_TOTAL_ROOMS) {
            entries.entrySet().removeIf(x -> x.getValue().expiresAt() <= now);
        }
        if (entries.size() < MAX_KEYS && totalRooms() + value.size() <= MAX_TOTAL_ROOMS) {
            entries.put(key, new Entry(value, now + TTL_MS));
        }
        return value;
    }

    /** 시간이 지난 목록은 다음 요청을 기다리지 않고 1분마다 지운다 (메모리에 남아 있지 않도록) */
    @org.springframework.scheduling.annotation.Scheduled(fixedDelay = 60_000)
    public void purgeExpired() {
        long now = System.currentTimeMillis();
        entries.entrySet().removeIf(x -> x.getValue().expiresAt() <= now);
    }

    private int totalRooms() {
        int n = 0;
        for (Entry e : entries.values()) n += e.value().size();
        return n;
    }

    /** 방 데이터가 바뀌면 호출 */
    public void invalidate() {
        entries.clear();
        version.incrementAndGet();
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    entries.clear();
                    version.incrementAndGet();
                }
            });
        }
    }
}
