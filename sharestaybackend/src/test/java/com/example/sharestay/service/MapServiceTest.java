package com.example.sharestay.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import com.example.sharestay.entity.Room;
import com.example.sharestay.repository.RoomRepository;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;

class MapServiceTest {

    private static Room room(long id, Double lat, Double lng, double price, String type, String desc) {
        Room r = new Room();
        r.setId(id);
        r.setLatitude(lat);
        r.setLongitude(lng);
        r.setRentPrice(price);
        r.setType(type);
        r.setDescription(desc);
        r.setRoomImages(new ArrayList<>());
        return r;
    }

    @Test
    void filtersInMemoryAndReadsDbOncePerVersion() {
        RoomRepository repo = mock(RoomRepository.class);
        when(repo.findAllVisible()).thenReturn(List.of(
                room(1, 37.5, 127.0, 500_000, "원룸", "주차 가능"),
                room(2, 35.1, 129.0, 400_000, "투룸", ""),
                room(3, null, null, 300_000, "원룸", ""),
                room(4, 37.6, 127.1, 9_000_000, "원룸", "")));
        RoomListCache cache = new RoomListCache();
        MapService s = new MapService(repo, cache);

        var seoul = s.getRoomsInBoundary(37.0, 126.5, 38.0, 127.5, 0.0, 5_000_000.0, null, null);
        assertEquals(List.of(1L), seoul.stream().map(m -> m.getRoomId()).toList());
        assertEquals(0, s.getRoomsInBoundary(37.0, 126.5, 38.0, 127.5, 0.0, 5_000_000.0, "투룸", null).size());
        assertEquals(1, s.getRoomsInBoundary(37.0, 126.5, 38.0, 127.5, 0.0, 5_000_000.0, null, List.of("주차")).size());
        assertEquals(2, s.getRoomsInBoundary(30.0, 120.0, 40.0, 130.0, 0.0, 5_000_000.0, null, null).size());
        verify(repo, times(1)).findAllVisible();

        cache.invalidate(); // 방이 바뀌면 다시 읽는다
        s.getRoomsInBoundary(30.0, 120.0, 40.0, 130.0, 0.0, 5_000_000.0, null, null);
        verify(repo, times(2)).findAllVisible();
    }
}
