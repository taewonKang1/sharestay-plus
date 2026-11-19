package com.example.sharestay.controller;

import com.example.sharestay.service.RoomService;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

/** 관리자: 매물 확인 배지와 사진 중복 의심 매물 관리 */
@RestController
@RequiredArgsConstructor
@RequestMapping("/api/admin/rooms")
@PreAuthorize("hasRole('ADMIN')")
public class AdminRoomTrustController {

    private final RoomService roomService;

    public record VerifyRequest(Boolean verified) {}

    @PatchMapping("/{roomId}/verified")
    public Map<String, Object> setVerified(@PathVariable Long roomId, @RequestBody VerifyRequest body) {
        boolean v = body != null && Boolean.TRUE.equals(body.verified());
        roomService.setRoomVerified(roomId, v);
        return Map.of("roomId", roomId, "verified", v);
    }

    public record StationRequest(String station, Integer distanceM) {}

    /** 가까운 역 정보 채우기: 비어 있는 방 목록 (관리자 브라우저가 카카오 지도로 찾아 채운다) */
    @GetMapping("/missing-station")
    public Map<String, Object> missingStation(@RequestParam(defaultValue = "200") int limit) {
        return Map.of("remaining", roomService.countMissingStation(), "rooms", roomService.roomsMissingStation(limit));
    }

    @PutMapping("/{roomId}/station")
    public Map<String, Object> setStation(@PathVariable Long roomId, @RequestBody StationRequest body) {
        roomService.setRoomStation(roomId, body == null ? null : body.station(), body == null ? null : body.distanceM());
        return Map.of("roomId", roomId, "ok", true);
    }

    @GetMapping("/duplicate-suspects")
    public List<Map<String, Object>> duplicateSuspects() {
        return roomService.duplicateSuspects();
    }

    @DeleteMapping("/{roomId}/duplicate-suspect")
    public Map<String, Object> clearDuplicate(@PathVariable Long roomId) {
        roomService.clearDuplicateSuspect(roomId);
        return Map.of("roomId", roomId, "cleared", true);
    }
}
