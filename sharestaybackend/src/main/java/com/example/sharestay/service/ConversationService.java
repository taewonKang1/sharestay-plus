package com.example.sharestay.service;

import com.example.sharestay.dto.CommunityDtos.*;
import com.example.sharestay.entity.ChatMessage;
import com.example.sharestay.entity.Conversation;
import com.example.sharestay.entity.Room;
import com.example.sharestay.entity.User;
import com.example.sharestay.repository.ChatMessageRepository;
import com.example.sharestay.repository.ConversationRepository;
import com.example.sharestay.repository.RoomRepository;
import jakarta.persistence.EntityNotFoundException;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;

@Service
@RequiredArgsConstructor
public class ConversationService {

    private final ConversationRepository conversationRepository;
    private final ChatMessageRepository messageRepository;
    private final RoomRepository roomRepository;
    private final CurrentUserService currentUser;
    private final com.example.sharestay.adminsettings.RoleChangePinService pinService;
    private final com.example.sharestay.repository.UserRepository userRepository;
    private final com.example.sharestay.push.Notifier notifier;
    private final com.example.sharestay.ai.ScamCheckService scamCheck;
    private final com.example.sharestay.moderation.BlockService blockService;

    /** 게스트가 방 호스트에게 문의 시작 (이미 있으면 기존 대화 반환) */
    @Transactional
    public ConversationResponse start(ConversationCreateRequest req) {
        User me = currentUser.require();
        if (req == null || req.roomId() == null) throw new IllegalArgumentException("방 정보가 없습니다.");
        Room room = roomRepository.findById(req.roomId())
                .orElseThrow(() -> new EntityNotFoundException("방을 찾을 수 없습니다."));
        User owner = RoommateApplicationService.ownerOf(room);
        if (owner == null) throw new IllegalArgumentException("이 방은 호스트 정보가 없어 문의할 수 없습니다.");
        if (owner.getId().equals(me.getId())) {
            throw new IllegalArgumentException("본인이 등록한 방에는 문의할 수 없습니다.");
        }
        if (room.isHiddenByAdmin() && !currentUser.isAdmin()) throw new EntityNotFoundException("방을 찾을 수 없습니다.");
        blockService.assertCanContact(me, owner);
        Conversation conv = conversationRepository.findByRoomIdAndGuestId(room.getId(), me.getId())
                .orElseGet(() -> {
                    if (!currentUser.isAdmin() && !startPerDay.tryAcquire("u" + me.getId())) {
                        throw new IllegalArgumentException("오늘은 새 문의를 더 시작할 수 없어요. 내일 다시 시도해 주세요.");
                    }
                    Conversation c = new Conversation();
                    c.setRoom(room);
                    c.setGuest(me);
                    c.setHostUser(owner);
                    return conversationRepository.save(c);
                });
        String first = CurrentUserService.clean(req.message(), 1000, "메시지", false);
        if (first != null) {
            limitSend(me);
            append(conv, me, first);
        }
        return toResponse(conv, me);
    }

    @Transactional(readOnly = true)
    public List<ConversationResponse> list() {
        User me = currentUser.require();
        return conversationRepository.findAllForUser(me.getId()).stream()
                .map(c -> toResponse(c, me)).toList();
    }

    @Transactional(readOnly = true)
    public UnreadCountResponse unread() {
        User me = currentUser.require();
        return new UnreadCountResponse(messageRepository.countAllUnread(me.getId()));
    }

    @Transactional
    public ConversationResponse get(Long id) {
        User me = currentUser.require();
        Conversation c = load(id, me, true);
        return toResponse(c, me);
    }

    /** 메시지 목록 조회 (조회하면 상대가 보낸 메시지는 읽음 처리) */
    @Transactional
    public List<MessageResponse> messages(Long id) {
        User me = currentUser.require();
        Conversation c = load(id, me, true);
        boolean admin = currentUser.isAdmin();
        if (isParticipant(c, me)) {
            messageRepository.markRead(c.getId(), me.getId(), LocalDateTime.now());
        }
        return messageRepository.findAllByConversationIdOrderByCreatedAtAsc(c.getId()).stream()
                .map(m -> toMessage(m, me, admin)).toList();
    }

    @Transactional
    public MessageResponse send(Long id, MessageCreateRequest req) {
        User me = currentUser.require();
        // 관리자는 참여하지 않은 대화방에도 운영진으로 메시지를 보낼 수 있다
        Conversation c = load(id, me, true);
        // 차단: 대화 참여자끼리 한쪽이라도 차단했으면 새 메시지를 보낼 수 없다
        if (isParticipant(c, me)) {
            blockService.assertCanContact(me, c.getGuest().getId().equals(me.getId()) ? c.getHostUser() : c.getGuest());
        }
        String content = CurrentUserService.clean(req == null ? null : req.content(), 1000, "메시지", true);
        limitSend(me);
        return toMessage(append(c, me, content), me, false);
    }

    /** 보낸 뒤 이 시간 안에만 전송을 취소할 수 있다 */
    static final java.time.Duration CANCEL_WINDOW = java.time.Duration.ofMinutes(5);
    static final String CANCELED_TEXT = "전송 취소된 메시지입니다.";

    /** 내가 보낸 메시지를 전송 취소한다. 상대 화면에서는 '전송 취소된 메시지'로 바뀐다 */
    @Transactional
    public MessageResponse cancel(Long conversationId, Long messageId) {
        User me = currentUser.require();
        Conversation c = load(conversationId, me, true);
        ChatMessage m = messageRepository.findById(messageId)
                .filter(x -> x.getConversation().getId().equals(c.getId()))
                .orElseThrow(() -> new EntityNotFoundException("메시지를 찾을 수 없습니다."));
        if (!m.getSender().getId().equals(me.getId())) {
            throw new AccessDeniedException("내가 보낸 메시지만 전송 취소할 수 있습니다.");
        }
        if (!m.isCanceled()) {
            if (m.getCreatedAt().plus(CANCEL_WINDOW).isBefore(LocalDateTime.now())) {
                throw new IllegalArgumentException("보낸 지 " + CANCEL_WINDOW.toMinutes() + "분이 지난 메시지는 전송 취소할 수 없습니다.");
            }
            m.setCanceledAt(LocalDateTime.now());
            messageRepository.saveAndFlush(m);
            // 대화 목록 미리보기: 마지막 메시지였으면 바로 앞 메시지로, 없으면 취소 문구
            ChatMessage last = messageRepository
                    .findFirstByConversationIdAndCanceledAtIsNullOrderByCreatedAtDescIdDesc(c.getId()).orElse(null);
            if (last == null || last.getCreatedAt().isBefore(m.getCreatedAt())) {
                c.setLastMessagePreview(CANCELED_TEXT);
            }
        }
        return toMessage(m, me, currentUser.isAdmin());
    }

    private ChatMessage append(Conversation c, User sender, String content) {
        ChatMessage m = new ChatMessage();
        m.setConversation(c);
        m.setSender(sender);
        m.setContent(content);
        messageRepository.save(m);
        c.setLastMessageAt(m.getCreatedAt());
        c.setLastMessagePreview(content.length() > 100 ? content.substring(0, 100) + "…" : content);
        // 상대방(들)에게 푸시 알림
        boolean staff = "ADMIN".equalsIgnoreCase(sender.getRole()) && (c.isSupportThread() || !isParticipant(c, sender));
        // 회원끼리의 대화만 AI 사기 점검 (운영진 메시지·운영진 1:1 대화는 제외)
        if (!staff && !c.isSupportThread()) scamCheck.schedule(m.getId(), content);
        String title = staff ? "ShareStay+ 운영진" : (sender.getNickname() == null ? "새 메시지" : sender.getNickname());
        for (User u : new User[]{c.getGuest(), c.getHostUser()}) {
            if (u != null && !u.getId().equals(sender.getId())) {
                notifier.notifyUser(u.getId(), title, content, "/messages/" + c.getId(), "conv-" + c.getId());
            }
        }
        return m;
    }

    private Conversation load(Long id, User me, boolean adminCanRead) {
        Conversation c = conversationRepository.findById(id)
                .orElseThrow(() -> new EntityNotFoundException("대화를 찾을 수 없습니다."));
        if (!isParticipant(c, me)) {
            if (!(adminCanRead && currentUser.isAdmin())) throw new AccessDeniedException("not a participant");
            // 남의 대화를 운영진이 볼 때는 관리자 비밀번호(잠금 해제 키)도 필요하다
            pinService.requireUnlock(unlockHeader());
        }
        return c;
    }

    private static String unlockHeader() {
        var attrs = org.springframework.web.context.request.RequestContextHolder.getRequestAttributes();
        if (attrs instanceof org.springframework.web.context.request.ServletRequestAttributes sra) {
            return sra.getRequest().getHeader("X-Admin-Unlock");
        }
        return null;
    }

    private static boolean isParticipant(Conversation c, User me) {
        return c.getGuest().getId().equals(me.getId()) || c.getHostUser().getId().equals(me.getId());
    }

    /** 룸메이트 구해요 글 작성자에게 대화 시작 (이미 있으면 기존 대화) */
    @Transactional
    public ConversationResponse openForPost(com.example.sharestay.roommate.RoommatePost post, String firstMessage) {
        User me = currentUser.require();
        User author = post.getAuthor();
        if (author.getId().equals(me.getId())) throw new IllegalArgumentException("본인 글에는 연락할 수 없습니다.");
        blockService.assertCanContact(me, author);
        Conversation c = conversationRepository.findFirstByPostIdAndGuestId(post.getId(), me.getId())
                .orElseGet(() -> {
                    Conversation n = new Conversation();
                    n.setPost(post);
                    n.setGuest(me);
                    n.setHostUser(author);
                    return conversationRepository.save(n);
                });
        String content = CurrentUserService.clean(firstMessage, 1000, "메시지", false);
        if (content != null && !content.isBlank()) append(c, me, content);
        return toResponse(c, me);
    }

    /** 관리자: 회원과의 운영진 1:1 대화를 찾거나 만든다 */
    @Transactional
    public ConversationResponse openSupport(Long userId, String firstMessage) {
        User me = currentUser.require();
        if (!currentUser.isAdmin()) throw new AccessDeniedException("관리자만 사용할 수 있습니다.");
        User target = userRepository.findById(userId)
                .orElseThrow(() -> new EntityNotFoundException("회원을 찾을 수 없습니다."));
        if (target.getId().equals(me.getId())) throw new IllegalArgumentException("본인에게는 보낼 수 없습니다.");
        Conversation c = conversationRepository.findFirstByGuestIdAndSupportTrueOrderByIdAsc(target.getId())
                .orElseGet(() -> {
                    Conversation n = new Conversation();
                    n.setGuest(target);
                    n.setHostUser(me);
                    n.setSupport(true);
                    return conversationRepository.save(n);
                });
        String content = CurrentUserService.clean(firstMessage, 1000, "메시지", false);
        if (content != null && !content.isBlank()) append(c, me, content);
        return toResponse(c, me);
    }

    /** 한 회원이 1분 30개, 하루 500개까지 (도배·사기 검사 한도 소진 방지) */
    private final com.example.sharestay.security.IpRateLimiter sendPerMinute = new com.example.sharestay.security.IpRateLimiter(60_000, 30, 50_000);
    private final com.example.sharestay.security.IpRateLimiter sendPerDay = new com.example.sharestay.security.IpRateLimiter(86_400_000, 500, 50_000);
    private final com.example.sharestay.security.IpRateLimiter startPerDay = new com.example.sharestay.security.IpRateLimiter(86_400_000, 60, 50_000);

    private void limitSend(User me) {
        if (currentUser.isAdmin()) return;
        String k = "u" + me.getId();
        if (!sendPerMinute.tryAcquire(k)) throw new IllegalArgumentException("메시지를 너무 빨리 보내고 있어요. 잠시 뒤에 보내 주세요.");
        if (!sendPerDay.tryAcquire(k)) throw new IllegalArgumentException("오늘 보낼 수 있는 메시지 수를 넘었어요. 내일 다시 보내 주세요.");
    }

    private ConversationResponse toResponse(Conversation c, User me) {
        boolean participant = isParticipant(c, me);
        boolean iAmHost = c.getHostUser().getId().equals(me.getId());
        User other = iAmHost ? c.getGuest() : c.getHostUser();
        long unread = participant ? messageRepository.countUnread(c.getId(), me.getId()) : 0;
        Room room = c.getRoom();
        var post = c.getPost();
        String title = room != null ? room.getTitle()
                : post != null ? "룸메이트 찾기 · " + post.getTitle()
                : "운영진 1:1 대화";
        String counterpart;
        if (!participant) counterpart = c.getGuest().getNickname() + " ↔ " + c.getHostUser().getNickname();
        else if (c.isSupportThread() && !iAmHost) counterpart = "ShareStay+ 운영진";
        else counterpart = other.getNickname();
        return new ConversationResponse(c.getId(), room != null ? room.getId() : null, title,
                c.getGuest().getId(), c.getGuest().getNickname(),
                c.getHostUser().getId(), c.getHostUser().getNickname(),
                counterpart, iAmHost, c.getLastMessagePreview(), c.getLastMessageAt(),
                unread, c.getCreatedAt(), other.getProfileImageUrl(), room != null ? room.getCode() : null,
                c.isSupportThread(), participant, post != null ? post.getCode() : null);
    }

    /** 전송 취소된 메시지는 내용을 비워서 준다. 관리자에게만 원문을 보여 준다 (사기·신고 확인용) */
    private static MessageResponse toMessage(ChatMessage m, User me, boolean viewerIsAdmin) {
        boolean canceled = m.isCanceled();
        String content = canceled && !viewerIsAdmin ? null : m.getContent();
        return new MessageResponse(m.getId(), m.getConversation().getId(), m.getSender().getId(),
                m.getSender().getNickname(), m.getSender().getId().equals(me.getId()),
                content, m.getCreatedAt(), m.getReadAt(),
                "ADMIN".equalsIgnoreCase(m.getSender().getRole()),
                "ADMIN".equalsIgnoreCase(m.getSender().getRole()) ? maskCode(m.getSender().getMemberCode()) : null,
                canceled ? null : m.getAiRisk(), canceled);
    }

    /** 운영진 회원번호: 앞 네 자리만 보이고 나머지는 * (예: M7K2****) */
    static String maskCode(String code) {
        if (code == null || code.isBlank()) return null;
        if (code.length() <= 4) return code;
        return code.substring(0, 4) + "*".repeat(code.length() - 4);
    }
}
