package com.example.sharestay.passwordreset;

import jakarta.servlet.http.HttpServletRequest;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequiredArgsConstructor
@RequestMapping("/api/password-reset")
public class PasswordResetController {

    private final PasswordResetService service;

    public record ResetRequest(String email) {}

    public record ResetConfirm(String token, String newPassword) {}

    /** 프론트가 메일 방식과 운영진 문의 방식 중 무엇을 보여 줄지 정한다 */
    @GetMapping("/status")
    public Map<String, Boolean> status() {
        return Map.of("emailEnabled", service.emailEnabled());
    }

    @PostMapping("/request")
    public ResponseEntity<Map<String, String>> request(@RequestBody ResetRequest body, HttpServletRequest http) {
        service.request(body == null ? null : body.email(), clientIp(http));
        return ResponseEntity.ok(Map.of("message", "가입된 이메일이라면 재설정 안내 메일을 보냈습니다. 메일함과 스팸함을 확인해 주세요."));
    }

    @PostMapping("/confirm")
    public ResponseEntity<Map<String, String>> confirm(@RequestBody ResetConfirm body) {
        if (body == null) throw new IllegalArgumentException("잘못된 요청입니다.");
        service.confirm(body.token(), body.newPassword());
        return ResponseEntity.ok(Map.of("message", "비밀번호를 변경했습니다. 새 비밀번호로 로그인해 주세요."));
    }

    private static String clientIp(HttpServletRequest http) {
        String fwd = http.getHeader("X-Forwarded-For");
        if (fwd != null && !fwd.isBlank()) return fwd.split(",")[0].trim();
        return http.getRemoteAddr();
    }
}
