package com.example.sharestay.controller;

import com.example.sharestay.entity.User;
import com.example.sharestay.repository.UserRepository;
import com.example.sharestay.security.SecurityUtils;
import com.example.sharestay.service.FirebaseService;
import java.util.Map;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.MediaType;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

/** 본인 프로필 사진 올리기·지우기 */
@Slf4j
@RestController
@RequiredArgsConstructor
@RequestMapping("/api/users/me/profile-image")
public class ProfileImageController {

    private static final Set<String> TYPES = Set.of("image/jpeg", "image/png", "image/webp", "image/gif");
    private static final long MAX_BYTES = 5L * 1024 * 1024;

    private final UserRepository userRepository;
    private final FirebaseService firebaseService;

    @Transactional
    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public Map<String, String> upload(@RequestParam("file") MultipartFile file) {
        User me = currentUser();
        if (file == null || file.isEmpty()) throw new IllegalArgumentException("이미지 파일을 골라 주세요.");
        String type = file.getContentType() == null ? "" : file.getContentType().toLowerCase();
        if (!TYPES.contains(type)) throw new IllegalArgumentException("jpg, png, webp, gif 이미지만 올릴 수 있습니다.");
        if (file.getSize() > MAX_BYTES) throw new IllegalArgumentException("이미지는 5MB 이하만 올릴 수 있습니다.");

        String previous = me.getProfileImageUrl();
        String url = firebaseService.uploadFile(file);
        me.setProfileImageUrl(url);
        userRepository.save(me);
        deleteQuietly(previous);
        return Map.of("profileImageUrl", url);
    }

    @Transactional
    @DeleteMapping
    public Map<String, String> remove() {
        User me = currentUser();
        String previous = me.getProfileImageUrl();
        me.setProfileImageUrl(null);
        userRepository.save(me);
        deleteQuietly(previous);
        return Map.of("message", "프로필 사진을 지웠습니다.");
    }

    private User currentUser() {
        String username = SecurityUtils.getCurrentUsername();
        if (username == null) throw new AccessDeniedException("로그인이 필요합니다.");
        return userRepository.findByUsername(username)
                .orElseThrow(() -> new AccessDeniedException("로그인이 필요합니다."));
    }

    private void deleteQuietly(String url) {
        if (url == null || url.isBlank()) return;
        try {
            firebaseService.deleteFile(url);
        } catch (RuntimeException e) {
            log.warn("이전 프로필 사진 정리 실패: {}", e.getClass().getSimpleName());
        }
    }
}
