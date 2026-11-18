package com.example.sharestay.controller;

import com.example.sharestay.adminsettings.RoleChangePinService;
import com.example.sharestay.dto.UserProfileResponse;
import com.example.sharestay.service.UserService;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

/** 관리자: 회원 권한(GUEST / HOST / ADMIN) 변경과 권한 변경 비밀번호 관리 */
@RestController
@RequiredArgsConstructor
@RequestMapping("/api/admin/users")
@PreAuthorize("hasRole('ADMIN')")
public class AdminUserRoleController {

    private final UserService userService;
    private final RoleChangePinService pinService;

    public record RoleChangeRequest(String role, String pin, String unlockToken) {}

    public record UnlockRequest(String pin) {}

    public record PinChangeRequest(String currentPin, String newPin) {}

    public record DemoRequest(Boolean demo) {}

    public record VerifyRequest(Boolean verified) {}

    /** 본인 확인 호스트 표시 지정·해제 */
    @PatchMapping("/{userId}/identity-verified")
    public UserProfileResponse setIdentityVerified(@PathVariable Long userId, @RequestBody VerifyRequest body) {
        return userService.setIdentityVerified(userId, body != null && Boolean.TRUE.equals(body.verified()));
    }

    /** 데모 계정 지정·해제 (회원 관리의 '데모 계정 숨기기' 대상) */
    @PatchMapping("/{userId}/demo")
    public UserProfileResponse setDemo(@PathVariable Long userId, @RequestBody DemoRequest body) {
        return userService.setDemo(userId, body != null && Boolean.TRUE.equals(body.demo()));
    }

    /** 권한 변경 전 4자리 비밀번호 확인 */
    @PatchMapping("/{userId}/role")
    public UserProfileResponse changeRole(@PathVariable Long userId, @RequestBody RoleChangeRequest body) {
        pinService.verifyPinOrUnlock(body == null ? null : body.pin(), body == null ? null : body.unlockToken());
        return userService.changeRole(userId, body == null ? null : body.role());
    }

    /** 비밀번호를 한 번 확인하고 12시간짜리 잠금 해제 키를 받는다 */
    @PostMapping("/role-pin/unlock")
    public RoleChangePinService.Unlock unlock(@RequestBody UnlockRequest body) {
        return pinService.unlock(body == null ? null : body.pin());
    }

    @GetMapping("/role-pin")
    public RoleChangePinService.Status pinStatus() {
        return pinService.status();
    }

    /** 최고 관리자 계정만 설정·변경 */
    @PutMapping("/role-pin")
    public Map<String, String> changePin(@RequestBody PinChangeRequest body) {
        pinService.change(body == null ? null : body.currentPin(), body == null ? null : body.newPin());
        return Map.of("message", "권한 변경 비밀번호를 저장했습니다.");
    }
}
