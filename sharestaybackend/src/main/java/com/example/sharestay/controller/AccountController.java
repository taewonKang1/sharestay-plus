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

    @GetMapping("/api/hosts/{hostUserId}/stats")
    public HostStatsResponse hostStats(@PathVariable Long hostUserId) {
        return service.hostStats(hostUserId);
    }
}
