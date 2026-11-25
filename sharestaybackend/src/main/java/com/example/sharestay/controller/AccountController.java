package com.example.sharestay.controller;

import com.example.sharestay.dto.CommunityDtos.HostStatsResponse;
import com.example.sharestay.dto.CommunityDtos.PasswordChangeRequest;
import com.example.sharestay.service.AccountService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequiredArgsConstructor
public class AccountController {

    private final AccountService service;

    @PutMapping("/api/account/password")
    public ResponseEntity<Void> changePassword(@RequestBody PasswordChangeRequest request) {
        service.changePassword(request);
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/api/account")
    public ResponseEntity<Void> withdraw(@RequestBody(required = false) com.example.sharestay.dto.CommunityDtos.WithdrawRequest request) {
        service.withdraw(request);
        return ResponseEntity.noContent().build();
    }

    /** 호스트 통계는 10분 동안 저장해 두고 쓴다 (공개 화면이라 반복 호출로 DB를 무겁게 만들지 못하게) */
    private final java.util.Map<Long, Object[]> statsCache = new java.util.concurrent.ConcurrentHashMap<>();
    private final com.example.sharestay.security.IpRateLimiter statsLimiter = new com.example.sharestay.security.IpRateLimiter(60_000, 60, 20_000);

    @GetMapping("/api/hosts/{hostUserId}/stats")
    public HostStatsResponse hostStats(@PathVariable Long hostUserId, jakarta.servlet.http.HttpServletRequest http) {
        long now = System.currentTimeMillis();
        Object[] hit = statsCache.get(hostUserId);
        if (hit != null && now - (Long) hit[0] < 600_000) return (HostStatsResponse) hit[1];
        if (!statsLimiter.tryAcquire(com.example.sharestay.loginlog.LoginRecordService.clientIp(http))) {
            throw new IllegalArgumentException("요청이 너무 많아요. 잠시 뒤에 다시 시도해 주세요.");
        }
        HostStatsResponse r = service.hostStats(hostUserId);
        if (statsCache.size() > 5000) statsCache.entrySet().removeIf(e -> now - (Long) e.getValue()[0] >= 600_000);
        if (statsCache.size() <= 5000) statsCache.put(hostUserId, new Object[]{now, r});
        return r;
    }
}
