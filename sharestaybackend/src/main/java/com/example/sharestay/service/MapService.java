package com.example.sharestay.service;

import com.example.sharestay.dto.MapDto;
import com.example.sharestay.dto.RoomImageResponse;
import com.example.sharestay.entity.Room;
import com.example.sharestay.repository.RoomRepository;
import lombok.Data;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.List;
import java.util.stream.Collectors;

@Service
@Transactional(readOnly = true)
@Data
public class MapService {

    private final RoomRepository roomRepository;
    private final com.example.sharestay.service.RoomListCache roomListCache;

    // 전체 방 지도 정보 조회
    public List<MapDto> getAllRoomsForMap() {
        return roomRepository.findAllVisible().stream()
                .map(room -> MapDto.builder()
                        .roomId(room.getId())
                        .code(room.getCode())
                        .title(room.getTitle())
                        .address(room.getAddress())
                        .type(room.getType())
                        .latitude(room.getLatitude())
                        .longitude(room.getLongitude())
                        .rentPrice(room.getRentPrice())
                        .availabilityStatus(availabilityStatusToString(room.getAvailabilityStatus()))
                        .description(room.getDescription())
                        .images(room.getRoomImages().stream()
                                .map(img -> new RoomImageResponse(img.getId(), img.getImageUrl()))
                                .collect(Collectors.toList()))
                        .build())
                .toList();
    }

    // 특정 좌표 기준 근처 방 조회 (거리 km 기준)
    public List<MapDto> getRoomsNearLocation(double userLat, double userLng, double radiusKm) {
        List<Room> rooms = roomRepository.findRoomsNearLocation(userLat, userLng, radiusKm);

        return rooms.stream()
                .map(room -> MapDto.builder()
                        .roomId(room.getId())
                        .code(room.getCode())
                        .title(room.getTitle())
                        .address(room.getAddress())
                        .type(room.getType())
                        .latitude(room.getLatitude())
                        .longitude(room.getLongitude())
                        .rentPrice(room.getRentPrice())
                        .availabilityStatus(availabilityStatusToString(room.getAvailabilityStatus()))
                        .description(room.getDescription())
                        .images(room.getRoomImages().stream()
                                .map(img -> new RoomImageResponse(img.getId(), img.getImageUrl()))
                                .collect(Collectors.toList()))
                        .build())
                .toList();
    }

    // 지도 경계 기반 근처 방 조회 (사각형 기준)
    public List<MapDto> getRoomsInBoundary(
            Double swLat, Double swLng, Double neLat, Double neLng,
            Double minPrice, Double maxPrice, String type, List<String> options
    ) {
        // 지도를 움직일 때마다 방 2천여 개를 DB에서 다시 읽지 않고, 60초 동안 보관한 전체 지도 정보에서 거른다
        return allMapRooms().stream()
                .filter(r -> r.getLatitude() != null && r.getLongitude() != null)
                .filter(r -> r.getLatitude() >= swLat && r.getLatitude() <= neLat)
                .filter(r -> r.getLongitude() >= swLng && r.getLongitude() <= neLng)
                .filter(r -> r.getRentPrice() >= minPrice && r.getRentPrice() <= maxPrice)
                .filter(r -> type == null || type.isEmpty() || type.equalsIgnoreCase(r.getType()))
                .filter(r -> {
                    if (options == null || options.isEmpty()) return true;
                    String description = r.getDescription() != null ? r.getDescription() : "";
                    return options.stream().allMatch(description::contains);
                })
                .toList();
    }

    private static final long MAP_TTL_MS = 60_000;
    private volatile List<MapDto> mapRooms;
    private volatile long mapRoomsExpiresAt;
    private volatile long mapRoomsVersion = -1;

    /** 공개된 방 전체의 지도 정보 (방이 등록·수정·삭제되면 바로 새로 읽는다) */
    private List<MapDto> allMapRooms() {
        long now = System.currentTimeMillis();
        long ver = roomListCache.version();
        List<MapDto> cached = mapRooms;
        if (cached != null && mapRoomsVersion == ver && now < mapRoomsExpiresAt) return cached;
        List<MapDto> loaded = getAllRoomsForMap();
        mapRooms = loaded;
        mapRoomsVersion = ver;
        mapRoomsExpiresAt = now + MAP_TTL_MS;
        return loaded;
    }

    // int 상태 코드를 String으로 변환
    private String availabilityStatusToString(int status) {
        return switch (status) {
            case 0 -> "모집중";
            case 1 -> "예약중";
            case 2 -> "마감";
            default -> "알 수 없음";
        };
    }

    // 특정 방 지도 정보 조회
    public MapDto getRoomMapInfo(Long roomId) {
        Room room = roomRepository.findById(roomId)
                .orElseThrow(() -> new RuntimeException("해당 방이 없습니다."));

        return MapDto.builder()
                .roomId(room.getId())
                        .code(room.getCode())
                .title(room.getTitle())
                .address(room.getAddress())
                .type(room.getType())
                .latitude(room.getLatitude())
                .longitude(room.getLongitude())
                .rentPrice(room.getRentPrice())
                .availabilityStatus(availabilityStatusToString(room.getAvailabilityStatus()))
                .description(room.getDescription())
                .images(room.getRoomImages().stream()
                        .map(img -> new RoomImageResponse(img.getId(), img.getImageUrl()))
                        .collect(Collectors.toList()))
                .build();
    }
}
