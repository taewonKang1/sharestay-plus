package com.example.sharestay.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.example.sharestay.entity.ChatMessage;
import com.example.sharestay.entity.Conversation;
import com.example.sharestay.entity.User;
import com.example.sharestay.repository.ChatMessageRepository;
import com.example.sharestay.repository.ConversationRepository;
import java.time.LocalDateTime;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.access.AccessDeniedException;

class ConversationCancelTest {

    private final ConversationRepository convs = mock(ConversationRepository.class);
    private final ChatMessageRepository msgs = mock(ChatMessageRepository.class);
    private final CurrentUserService current = mock(CurrentUserService.class);
    private final com.example.sharestay.adminsettings.RoleChangePinService pin = mock(com.example.sharestay.adminsettings.RoleChangePinService.class);
    private final ConversationService service = new ConversationService(convs, msgs, null, current, pin, null, null, null, null);

    private User guest;
    private User host;
    private Conversation conv;

    private static User user(long id) {
        User u = new User("u" + id + "@t.com", "", "local", "n" + id, null, null, "GUEST", null);
        u.setId(id);
        return u;
    }

    private ChatMessage msg(long id, User sender, LocalDateTime at) {
        ChatMessage m = new ChatMessage();
        m.setId(id);
        m.setConversation(conv);
        m.setSender(sender);
        m.setContent("secret");
        m.setCreatedAt(at);
        when(msgs.findById(id)).thenReturn(Optional.of(m));
        return m;
    }

    @BeforeEach
    void setUp() {
        guest = user(1);
        host = user(2);
        conv = new Conversation();
        conv.setId(100L);
        conv.setGuest(guest);
        conv.setHostUser(host);
        conv.setLastMessagePreview("secret");
        when(convs.findById(100L)).thenReturn(Optional.of(conv));
        when(msgs.findFirstByConversationIdAndCanceledAtIsNullOrderByCreatedAtDescIdDesc(100L)).thenReturn(Optional.empty());
    }

    @Test
    void senderCanCancelRecentMessage() {
        when(current.require()).thenReturn(guest);
        ChatMessage m = msg(5, guest, LocalDateTime.now().minusMinutes(1));

        var res = service.cancel(100L, 5L);

        assertTrue(res.canceled());
        assertNull(res.content());
        assertNotNull(m.getCanceledAt());
        assertEquals(ConversationService.CANCELED_TEXT, conv.getLastMessagePreview());
    }

    @Test
    void otherPersonCannotCancel() {
        when(current.require()).thenReturn(host);
        msg(6, guest, LocalDateTime.now());
        assertThrows(AccessDeniedException.class, () -> service.cancel(100L, 6L));
    }

    @Test
    void tooOldMessageCannotBeCanceled() {
        when(current.require()).thenReturn(guest);
        ChatMessage m = msg(7, guest, LocalDateTime.now().minusMinutes(6));
        assertThrows(IllegalArgumentException.class, () -> service.cancel(100L, 7L));
        assertNull(m.getCanceledAt());
    }

    @Test
    void canceledMessageHiddenFromParticipantButShownToAdmin() {
        ChatMessage m = msg(8, guest, LocalDateTime.now());
        m.setCanceledAt(LocalDateTime.now());
        when(msgs.findAllByConversationIdOrderByCreatedAtAsc(100L)).thenReturn(java.util.List.of(m));

        when(current.require()).thenReturn(host);
        assertNull(service.messages(100L).get(0).content());

        User admin = user(9);
        admin.setRole("ADMIN");
        when(current.require()).thenReturn(admin);
        when(current.isAdmin()).thenReturn(true);
        var seen = service.messages(100L).get(0);
        assertEquals("secret", seen.content());
        assertTrue(seen.canceled());
        verify(pin).requireUnlock(any());

        // 잠금 해제 키가 없으면 운영진도 남의 대화를 못 본다
        doThrow(new AccessDeniedException("관리자 비밀번호를 다시 입력해 주세요.")).when(pin).requireUnlock(any());
        assertThrows(AccessDeniedException.class, () -> service.messages(100L));
    }
}
