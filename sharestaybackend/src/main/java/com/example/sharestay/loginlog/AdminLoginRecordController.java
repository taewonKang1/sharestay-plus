package com.example.sharestay.loginlog;

import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

/** 관리자: 로그인 기록 조회 */
@RestController
@RequiredArgsConstructor
@RequestMapping("/api/admin/logins")
@PreAuthorize("hasRole('ADMIN')")
public class AdminLoginRecordController {

    private final LoginRecordService service;

    @GetMapping
    public List<Map<String, Object>> recent(@RequestParam(defaultValue = "100") int limit) {
        return service.recent(limit);
    }

    @GetMapping("/users/{userId}")
    public List<Map<String, Object>> forUser(@PathVariable Long userId, @RequestParam(defaultValue = "30") int limit) {
        return service.forUser(userId, limit);
    }

    @GetMapping("/last")
    public Map<Long, Map<String, Object>> lastPerUser() {
        return service.lastPerUser();
    }
}
