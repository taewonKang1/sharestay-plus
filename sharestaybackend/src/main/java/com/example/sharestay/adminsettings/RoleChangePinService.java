package com.example.sharestay.adminsettings;

import com.example.sharestay.security.SecurityUtils;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 권한 변경용 4자리 비밀번호.
 * - BCrypt 해시로 DB(app_settings)에 저장
 * - 설정·변경은 최고 관리자 계정(app.admin.owner-username, 기본 admin@test.com)만 가능
 * - 관리자 계정마다 5번 틀리면 15분 동안 잠금
 */
@Slf4j
@Service
public class RoleChangePinService {

    static final String KEY = "role_change_pin_hash";
    static final int MAX_FAILURES = 5;
    static final Duration LOCK = Duration.ofMinutes(15);

    private final AppSettingRepository repository;
    private final PasswordEncoder passwordEncoder;
    private final String ownerUsername;
    private final Map<String, Attempts> attempts = new ConcurrentHashMap<>();

    private record Attempts(int failures, Instant lockedUntil) {}

    public record Status(boolean configured, boolean canManage, String ownerUsername) {}

    public RoleChangePinService(AppSettingRepository repository,
                                PasswordEncoder passwordEncoder,
                                @Value("${app.admin.owner-username:admin@test.com}") String ownerUsername) {
        this.repository = repository;
        this.passwordEncoder = passwordEncoder;
        this.ownerUsername = ownerUsername.trim();
    }

    public String ownerUsername() {
        return ownerUsername;
    }

    public boolean isOwner(String username) {
        return username != null && username.equalsIgnoreCase(ownerUsername);
    }

    @Transactional(readOnly = true)
    public Status status() {
        return new Status(storedHash() != null, isOwner(SecurityUtils.getCurrentUsername()), ownerUsername);
    }

    /** 최고 관리자만 설정·변경. 이미 설정되어 있으면 현재 비밀번호가 맞아야 한다 */
    @Transactional
    public void change(String currentPin, String newPin) {
        String me = SecurityUtils.getCurrentUsername();
        if (!isOwner(me)) {
            throw new AccessDeniedException("권한 변경 비밀번호는 " + ownerUsername + " 계정만 바꿀 수 있습니다.");
        }
        String next = newPin == null ? "" : newPin.trim();
        if (!next.matches("\\d{4}")) {
            throw new IllegalArgumentException("새 비밀번호는 숫자 4자리로 입력해 주세요.");
        }
        String hash = storedHash();
        if (hash != null) {
            checkLock(me);
            if (currentPin == null || !passwordEncoder.matches(currentPin.trim(), hash)) {
                fail(me, "현재 비밀번호가 올바르지 않습니다.");
            }
        }
        AppSetting s = repository.findById(KEY).orElseGet(() -> new AppSetting(KEY));
        s.update(passwordEncoder.encode(next), me);
        repository.save(s);
        attempts.remove(me);
        log.info("권한 변경 비밀번호가 {} 계정에 의해 {}되었습니다.", me, hash == null ? "설정" : "변경");
    }

    /** 권한 변경 직전에 호출 */
    @Transactional(readOnly = true)
    public void verify(String pin) {
        String hash = storedHash();
        if (hash == null) {
            throw new IllegalStateException("권한 변경 비밀번호가 아직 없습니다. " + ownerUsername + " 계정으로 먼저 설정해 주세요.");
        }
        String me = String.valueOf(SecurityUtils.getCurrentUsername());
        checkLock(me);
        if (pin == null || !pin.trim().matches("\\d{4}") || !passwordEncoder.matches(pin.trim(), hash)) {
            fail(me, "권한 변경 비밀번호가 올바르지 않습니다.");
        }
        attempts.remove(me);
    }

    private String storedHash() {
        return repository.findById(KEY).map(AppSetting::getValue).filter(v -> v != null && !v.isBlank()).orElse(null);
    }

    private void checkLock(String who) {
        Attempts a = attempts.get(who);
        Instant now = Instant.now();
        if (a != null && a.lockedUntil() != null) {
            if (now.isBefore(a.lockedUntil())) {
                long min = Math.max(1, Duration.between(now, a.lockedUntil()).toMinutes());
                throw new IllegalStateException("비밀번호를 여러 번 틀려 잠겼습니다. " + min + "분 뒤에 다시 시도해 주세요.");
            }
            attempts.remove(who);
        }
    }

    private void fail(String who, String message) {
        Attempts a = attempts.get(who);
        int failures = (a == null ? 0 : a.failures()) + 1;
        if (failures >= MAX_FAILURES) {
            attempts.put(who, new Attempts(0, Instant.now().plus(LOCK)));
            log.warn("권한 변경 비밀번호 {}회 오류로 잠금: {}", MAX_FAILURES, who);
            throw new IllegalStateException("비밀번호를 " + MAX_FAILURES + "번 틀려 15분 동안 잠겼습니다.");
        }
        attempts.put(who, new Attempts(failures, null));
        throw new IllegalArgumentException(message + " (" + failures + "/" + MAX_FAILURES + ")");
    }
}
