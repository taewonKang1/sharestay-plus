package com.example.sharestay.service;

import com.example.sharestay.entity.User;
import com.example.sharestay.repository.UserRepository;
import com.example.sharestay.security.SecurityUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

import java.util.Optional;

@Service
@RequiredArgsConstructor
public class CurrentUserService {

    private final UserRepository userRepository;

    /** 로그인한 사용자 (없으면 403) */
    public User require() {
        return find().orElseThrow(() -> new AccessDeniedException("login required"));
    }

    /** 로그인한 사용자 (비로그인이면 empty) */
    public Optional<User> find() {
        String username = SecurityUtils.getCurrentUsername();
        if (username == null) return Optional.empty();
        return userRepository.findByUsername(username);
    }

    public boolean isAdmin() {
        return SecurityUtils.isAdmin();
    }

    /** 입력 문자열 정리 + 길이 검증 */
    public static String clean(String value, int max, String fieldName, boolean required) {
        String v = value == null ? "" : value.trim();
        if (required && v.isEmpty()) {
            throw new IllegalArgumentException(fieldName + "을(를) 입력해 주세요.");
        }
        if (v.length() > max) {
            throw new IllegalArgumentException(fieldName + "은(는) " + max + "자 이내로 입력해 주세요.");
        }
        return v.isEmpty() ? null : v;
    }
}
