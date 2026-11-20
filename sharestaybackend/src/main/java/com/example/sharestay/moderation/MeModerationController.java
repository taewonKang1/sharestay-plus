package com.example.sharestay.moderation;

import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

/** 로그인 회원: 숨긴 방, 차단한 사용자 (SecurityConfig의 anyRequest().authenticated()로 로그인 필요) */
@RestController
@RequiredArgsConstructor
@RequestMapping("/api/me")
public class MeModerationController {

    private final HiddenRoomService hiddenRoomService;
    private final BlockService blockService;

    @GetMapping("/hidden-rooms")
    public List<HiddenRoomService.HiddenRoomResponse> hiddenRooms() {
        return hiddenRoomService.list();
    }

    @PostMapping("/hidden-rooms/{roomId}")
    public Map<String, Object> hideRoom(@PathVariable Long roomId) {
        hiddenRoomService.hide(roomId);
        return Map.of("roomId", roomId, "hidden", true);
    }

    @DeleteMapping("/hidden-rooms/{roomId}")
    public ResponseEntity<Void> unhideRoom(@PathVariable Long roomId) {
        hiddenRoomService.unhide(roomId);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/blocks")
    public List<BlockService.BlockedUserResponse> blocks() {
        return blockService.list();
    }

    @PostMapping("/blocks/{userId}")
    public BlockService.BlockedUserResponse block(@PathVariable Long userId) {
        return blockService.block(userId);
    }

    @DeleteMapping("/blocks/{userId}")
    public ResponseEntity<Void> unblock(@PathVariable Long userId) {
        blockService.unblock(userId);
        return ResponseEntity.noContent().build();
    }
}
