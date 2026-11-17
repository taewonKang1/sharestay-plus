package com.example.sharestay.adminsettings;

import com.example.sharestay.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** 최고 관리자 계정은 항상 ADMIN 권한을 유지한다 (서버 시작 시 확인) */
@Slf4j
@Component
@RequiredArgsConstructor
public class OwnerAccountInitializer {

    private final UserRepository userRepository;
    private final RoleChangePinService ownerPolicy;

    @EventListener(ApplicationReadyEvent.class)
    @Transactional
    public void ensureOwnerIsAdmin() {
        userRepository.findByUsername(ownerPolicy.ownerUsername()).ifPresent(u -> {
            if (!"ADMIN".equalsIgnoreCase(u.getRole())) {
                u.setRole("ADMIN");
                userRepository.save(u);
                log.warn("{} 계정 권한을 ADMIN으로 되돌렸습니다.", ownerPolicy.ownerUsername());
            }
        });
    }
}
