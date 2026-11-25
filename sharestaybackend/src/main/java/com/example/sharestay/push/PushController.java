package com.example.sharestay.push;

import com.example.sharestay.loginlog.LoginRecordService;
import com.example.sharestay.repository.UserRepository;
import jakarta.servlet.http.HttpServletRequest;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequiredArgsConstructor
@RequestMapping("/api/push")
public class PushController {

    private final PushService pushService;
    private final UserRepository userRepository;

    public record Keys(String p256dh, String auth) {}
    public record SubscribeRequest(String endpoint, Keys keys) {}
    public record EndpointRequest(String endpoint) {}

    /** 구독에 쓰는 공개 키 (누구나) */
    @GetMapping("/public-key")
    public Map<String, String> publicKey() {
        return Map.of("publicKey", pushService.publicKey());
    }

    @PostMapping("/subscribe")
    public Map<String, Object> subscribe(Authentication auth, HttpServletRequest req, @RequestBody SubscribeRequest body) {
        Long uid = me(auth);
        if (body == null || body.keys() == null) throw new IllegalArgumentException("알림 정보가 없습니다.");
        pushService.subscribe(uid, body.endpoint(), body.keys().p256dh(), body.keys().auth(),
                LoginRecordService.deviceName(req.getHeader("User-Agent"), null));
        return Map.of("ok", true, "devices", pushService.deviceCount(uid));
    }

    @PostMapping("/unsubscribe")
    public Map<String, Object> unsubscribe(Authentication auth, @RequestBody EndpointRequest body) {
        Long uid = me(auth);
        pushService.unsubscribe(uid, body == null ? null : body.endpoint());
        return Map.of("ok", true);
    }

    /** 내 기기로 시험 알림 */
    @PostMapping("/test")
    public Map<String, Object> test(Authentication auth) {
        Long uid = me(auth);
        pushService.sendToUser(uid, "ShareStay+ 알림 켜짐", "새 메시지와 지원 소식을 이렇게 알려 드려요.", "/messages", "test");
        return Map.of("ok", true, "devices", pushService.deviceCount(uid));
    }

    private Long me(Authentication auth) {
        if (auth == null) throw new org.springframework.security.access.AccessDeniedException("login required");
        return userRepository.findByUsername(auth.getName()).map(com.example.sharestay.entity.User::getId)
                .orElseThrow(() -> new org.springframework.security.access.AccessDeniedException("login required"));
    }
}
