package com.example.sharestay.adminsettings;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.util.Optional;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.test.util.ReflectionTestUtils;

/** 관리자 비밀번호 잠금 해제 키: 맞는 비밀번호로만 발급, 본인만, 비밀번호가 바뀌면 무효 */
class RoleChangePinUnlockTest {

    private final AtomicReference<AppSetting> stored = new AtomicReference<>();
    private RoleChangePinService service;

    private static void loginAs(String username) {
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(username, null, java.util.List.of()));
    }

    @BeforeEach
    void setUp() {
        AppSettingRepository repo = mock(AppSettingRepository.class);
        when(repo.findById(any())).thenAnswer(inv -> Optional.ofNullable(stored.get()));
        when(repo.save(any())).thenAnswer(inv -> {
            stored.set(inv.getArgument(0));
            return inv.getArgument(0);
        });
        service = new RoleChangePinService(repo, new BCryptPasswordEncoder(4), "admin@test.com");
        ReflectionTestUtils.setField(service, "unlockSecret", "test-secret-test-secret-test-secret-123");
        loginAs("admin@test.com");
        service.change(null, "1234");
    }

    @AfterEach
    void clear() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void rightPinGivesWorkingKey() {
        var unlock = service.unlock("1234");
        assertThat(service.isUnlocked(unlock.token())).isTrue();
        service.verifyPinOrUnlock(null, unlock.token()); // 비밀번호 없이 통과
    }

    @Test
    void wrongPinGivesNoKey() {
        assertThatThrownBy(() -> service.unlock("0000")).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void tamperedOrForeignKeyIsRejected() {
        String token = service.unlock("1234").token();
        assertThat(service.isUnlocked(token + "x")).isFalse();
        assertThat(service.isUnlocked("abc.def")).isFalse();
        loginAs("kim1@test.com");
        assertThat(service.isUnlocked(token)).isFalse();
        assertThatThrownBy(() -> service.requireUnlock(token)).isInstanceOf(org.springframework.security.access.AccessDeniedException.class);
    }

    @Test
    void changingPinInvalidatesKey() {
        String token = service.unlock("1234").token();
        service.change("1234", "5678");
        assertThat(service.isUnlocked(token)).isFalse();
    }
}
