package com.example.sharestay.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.example.sharestay.adminsettings.RoleChangePinService;
import com.example.sharestay.entity.Ban;
import com.example.sharestay.entity.BanHistory;
import com.example.sharestay.entity.User;
import com.example.sharestay.repository.BanHistoryRepository;
import com.example.sharestay.repository.BanRepository;
import com.example.sharestay.repository.UserRepository;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.test.util.ReflectionTestUtils;

class BanServiceOwnerTest {

    private final BanRepository bans = mock(BanRepository.class);
    private final BanHistoryRepository history = mock(BanHistoryRepository.class);
    private final RoleChangePinService owner = new RoleChangePinService(null, null, "admin@test.com");
    private final BanService service = new BanService(bans, history, mock(UserRepository.class), owner);

    private static Ban activeBan(long banId, long userId, String username) {
        User u = new User(username, "", "local", "n", null, null, "ADMIN", null);
        u.setId(userId);
        Ban b = Ban.createBan(u, "test", LocalDateTime.now().plusDays(3), null);
        ReflectionTestUtils.setField(b, "id", banId);
        ReflectionTestUtils.setField(b, "isActive", true);
        return b;
    }

    @Test
    void ownerBanIsReleasedOnCheck() {
        Ban b = activeBan(10, 1, "ADMIN@test.com");
        when(bans.findFirstByUserIdAndIsActiveTrueOrderByIdDesc(1L)).thenReturn(Optional.of(b));
        when(bans.deactivateIfActive(10L)).thenReturn(1);

        assertTrue(service.getActiveBanByUserId(1L).isEmpty());
        assertFalse(b.isActive());
        ArgumentCaptor<BanHistory> h = ArgumentCaptor.forClass(BanHistory.class);
        verify(history).save(h.capture());
        assertEquals("AUTO_OWNER_RELEASE", h.getValue().getAction());
        assertFalse(service.isBannedCached(1L));
    }

    @Test
    void normalUserBanStays() {
        Ban b = activeBan(11, 2, "someone@test.com");
        when(bans.findFirstByUserIdAndIsActiveTrueOrderByIdDesc(2L)).thenReturn(Optional.of(b));

        assertTrue(service.getActiveBanByUserId(2L).isPresent());
        verify(bans, never()).deactivateIfActive(anyLong());
        verify(history, never()).save(any());
    }

    @Test
    void schedulerReleasesOwnerBan() {
        Ban b = activeBan(12, 1, "admin@test.com");
        when(bans.findByIsActiveTrueAndEndDateBefore(any())).thenReturn(List.of());
        when(bans.findByIsActiveTrueAndUserUsernameIgnoreCase("admin@test.com")).thenReturn(List.of(b));
        when(bans.deactivateIfActive(12L)).thenReturn(1);

        assertEquals(1, service.releaseExpiredBans());
        assertFalse(b.isActive());
    }
}
