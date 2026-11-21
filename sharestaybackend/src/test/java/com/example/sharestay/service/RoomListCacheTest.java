package com.example.sharestay.service;

import static org.junit.jupiter.api.Assertions.*;

import com.example.sharestay.dto.RoomResponse;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;

class RoomListCacheTest {

    private static List<RoomResponse> rooms(int n) {
        return Collections.nCopies(n, (RoomResponse) null).stream().map(x -> new RoomResponse()).toList();
    }

    @Test
    void cachesWithinBudget() {
        RoomListCache c = new RoomListCache();
        AtomicInteger loads = new AtomicInteger();
        c.get("a", () -> { loads.incrementAndGet(); return rooms(10); });
        c.get("a", () -> { loads.incrementAndGet(); return rooms(10); });
        assertEquals(1, loads.get());
    }

    @Test
    void doesNotKeepMoreThanTotalRoomBudget() {
        RoomListCache c = new RoomListCache();
        int per = 2_000;
        int keys = RoomListCache.MAX_TOTAL_ROOMS / per;
        for (int i = 0; i < keys + 5; i++) { final int k = i; c.get("k" + k, () -> rooms(per)); }
        AtomicInteger loads = new AtomicInteger();
        c.get("k" + (keys + 4), () -> { loads.incrementAndGet(); return rooms(per); });
        assertEquals(1, loads.get(), "예산을 넘는 목록은 캐시하지 않고 매번 새로 읽는다");
    }
}
