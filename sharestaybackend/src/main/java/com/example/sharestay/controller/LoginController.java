package com.example.sharestay.controller;

import com.example.sharestay.dto.LoginRequest;
import com.example.sharestay.entity.Ban;
import com.example.sharestay.entity.User;
import com.example.sharestay.repository.UserRepository;
import com.example.sharestay.service.BanService;
import com.example.sharestay.service.JwtService;
import jakarta.persistence.EntityNotFoundException;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
@RequiredArgsConstructor
public class LoginController {

    private final AuthenticationManager authenticationManager;
    private final JwtService jwtService;
    private final UserRepository userRepository;
    private final BanService banService;
    private final com.example.sharestay.loginlog.LoginRecordService loginRecordService;
    /** 실패 횟수: "ip|..." 또는 "user|..." → [창 시작(분), 실패 수] */
    private final java.util.Map<String, long[]> failures = new java.util.concurrent.ConcurrentHashMap<>();
    private static final int IP_LIMIT = 20;      // IP당 15분에 20번 실패하면 잠시 막음
    private static final int USER_IP_LIMIT = 10; // 같은 IP에서 한 계정에 15분 10번 실패하면 그 IP만 막음
    private static final int USER_LIMIT = 100;   // 계정 전체로는 15분 100번 (남이 일부러 틀려서 주인을 잠그기 어렵게)
    private static final long WINDOW_MIN = 15;

    private boolean blocked(String key, int limit) {
        long[] v = failures.get(key);
        long now = System.currentTimeMillis() / 60_000;
        return v != null && now - v[0] < WINDOW_MIN && v[1] >= limit;
    }

    private void fail(String key) {
        long now = System.currentTimeMillis() / 60_000;
        if (failures.size() > 100_000) {
            // 창이 끝난 기록만 지운다 (전부 비우면 진행 중인 차단이 풀린다)
            failures.entrySet().removeIf(e -> now - e.getValue()[0] >= WINDOW_MIN);
            if (failures.size() > 100_000) return;
        }
        failures.compute(key, (k, v) -> v == null || now - v[0] >= WINDOW_MIN ? new long[]{now, 1} : new long[]{v[0], v[1] + 1});
    }

    @PostMapping("/login")
    public ResponseEntity<?> login(@RequestBody LoginRequest loginRequest, jakarta.servlet.http.HttpServletRequest http) {
        Long attemptedUserId = null;
        String ipKey = "ip|" + com.example.sharestay.loginlog.LoginRecordService.clientIp(http);
        String userKey = "user|" + String.valueOf(loginRequest.getUsername()).trim().toLowerCase();
        String userIpKey = userKey + "|" + ipKey;
        if (blocked(ipKey, IP_LIMIT) || blocked(userIpKey, USER_IP_LIMIT) || blocked(userKey, USER_LIMIT)) {
            loginRecordService.record(http, null, loginRequest.getUsername(), "PASSWORD", false, "RATE_LIMITED");
            return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                    .body(Map.of("message", "로그인 시도가 너무 많아요. 15분 뒤에 다시 시도해 주세요."));
        }
        try {
            // 1) 사용자 조회
            User user = userRepository.findByUsername(loginRequest.getUsername())
                    .orElseThrow(() -> new EntityNotFoundException("User not found"));
            attemptedUserId = user.getId();

            // 2) 비밀번호 인증 (정지 안내는 비밀번호가 맞을 때만 보여 준다)
            authenticationManager.authenticate(
                    new UsernamePasswordAuthenticationToken(loginRequest.getUsername(), loginRequest.getPassword()));

            // 3) 정지 여부 확인
            Optional<Ban> activeBan = banService.getActiveBanByUserId(user.getId());
            if (activeBan.isPresent()) {
                Ban ban = activeBan.get();
                loginRecordService.record(http, user.getId(), user.getUsername(), "PASSWORD", false, "BANNED");
                Map<String, Object> body = new HashMap<>();
//                body.put("message", "정지된 계정입니다.");
                body.put("banId", ban.getId());
                body.put("endDate", ban.getEndDate()); // null이면 영구정지로 간주
                body.put("permanent", ban.getEndDate() == null);
                return ResponseEntity.status(HttpStatus.FORBIDDEN).body(body);
            }

            String token = jwtService.generateToken(loginRequest.getUsername());
            loginRecordService.record(http, user.getId(), user.getUsername(), "PASSWORD", true, null);
            return ResponseEntity.ok()
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                    .body(Map.of("accessToken", token));
        } catch (EntityNotFoundException | BadCredentialsException e) {
            fail(ipKey);
            fail(userIpKey);
            fail(userKey);
            loginRecordService.record(http, attemptedUserId, loginRequest.getUsername(), "PASSWORD", false, "BAD_CREDENTIALS");
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("message", "아이디 또는 비밀번호가 올바르지 않습니다."));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("message", "로그인 처리 중 오류가 발생했습니다."));
        }
    }
}
