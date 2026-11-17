package com.example.sharestay.controller;

import com.example.sharestay.dto.UserProfileResponse;
import com.example.sharestay.service.UserService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

/** 관리자: 회원 권한(GUEST / HOST / ADMIN) 변경 */
@RestController
@RequiredArgsConstructor
@RequestMapping("/api/admin/users")
@PreAuthorize("hasRole('ADMIN')")
public class AdminUserRoleController {

    private final UserService userService;

    public record RoleChangeRequest(String role) {}

    @PatchMapping("/{userId}/role")
    public UserProfileResponse changeRole(@PathVariable Long userId, @RequestBody RoleChangeRequest body) {
        return userService.changeRole(userId, body == null ? null : body.role());
    }
}
