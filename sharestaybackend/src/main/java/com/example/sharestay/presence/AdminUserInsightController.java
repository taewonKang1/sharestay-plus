package com.example.sharestay.presence;

import com.example.sharestay.entity.User;
import com.example.sharestay.loginlog.LoginRecordRepository;
import com.example.sharestay.loginlog.LoginRecordService;
import com.example.sharestay.repository.UserRepository;
import jakarta.persistence.EntityManager;
import jakarta.persistence.EntityNotFoundException;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

/** 관리자: 회원 한 명의 접속·활동 정보를 한 번에 */
@RestController
@RequiredArgsConstructor
@RequestMapping("/api/admin/users")
@PreAuthorize("hasRole('ADMIN')")
public class AdminUserInsightController {

    private final UserRepository userRepository;
    private final PresenceService presenceService;
    private final LoginRecordService loginRecordService;
    private final LoginRecordRepository loginRecordRepository;
    private final EntityManager em;
    private final com.example.sharestay.adminsettings.RoleChangePinService pinService;

    /** 활동 내역: 관리자 비밀번호 잠금 해제 키가 있어야 볼 수 있다 */
    @GetMapping("/{userId}/activity")
    @Transactional(readOnly = true)
    public Map<String, Object> activity(@PathVariable Long userId,
                                        @RequestHeader(value = "X-Admin-Unlock", required = false) String unlock) {
        pinService.requireUnlock(unlock);
        userRepository.findById(userId).orElseThrow(() -> new EntityNotFoundException("회원을 찾을 수 없습니다."));
        Map<String, Object> out = new LinkedHashMap<>();

        Map<String, Object> counts = new LinkedHashMap<>();
        counts.put("rooms", count("select count(r) from Room r where r.host.user.id = :id", userId));
        counts.put("applications", count("select count(a) from RoommateApplication a where a.applicant.id = :id", userId));
        counts.put("conversations", count("select count(c) from Conversation c where c.guest.id = :id or c.hostUser.id = :id", userId));
        counts.put("messages", count("select count(m) from ChatMessage m where m.sender.id = :id", userId));
        counts.put("reviews", count("select count(r) from RoomReview r where r.author.id = :id", userId));
        counts.put("favorites", count("select count(f) from Favorite f where f.user.id = :id", userId));
        counts.put("inquiries", count("select count(i) from SupportInquiry i where i.user.id = :id", userId));
        counts.put("bans", count("select count(b) from Ban b where b.user.id = :id", userId));
        out.put("counts", counts);

        out.put("rooms", rows("select r.id, r.code, r.title, r.address, r.rentPrice, r.createdAt from Room r where r.host.user.id = :id order by r.id desc",
                userId, "id", "code", "title", "address", "rentPrice", "createdAt"));
        out.put("applications", rows("select a.id, a.room.code, a.room.title, a.status, a.message, a.createdAt from RoommateApplication a where a.applicant.id = :id order by a.createdAt desc",
                userId, "id", "roomCode", "roomTitle", "status", "message", "createdAt"));
        out.put("conversations", rows("select c.id, c.room.code, c.room.title, c.guest.nickname, c.hostUser.nickname, c.lastMessageAt, "
                        + "(select count(m) from ChatMessage m where m.conversation = c and m.sender.id = :id) "
                        + "from Conversation c where c.guest.id = :id or c.hostUser.id = :id order by c.lastMessageAt desc",
                userId, "id", "roomCode", "roomTitle", "guestNickname", "hostNickname", "lastMessageAt", "sentByUser"));
        out.put("reviews", rows("select r.id, r.room.code, r.room.title, r.rating, r.content, r.createdAt from RoomReview r where r.author.id = :id order by r.createdAt desc",
                userId, "id", "roomCode", "roomTitle", "rating", "content", "createdAt"));
        out.put("favorites", rows("select f.id, f.room.code, f.room.title, f.likedAt from Favorite f where f.user.id = :id order by f.id desc",
                userId, "id", "roomCode", "roomTitle", "likedAt"));
        out.put("inquiries", rows("select i.id, i.category, i.title, i.answeredAt, i.createdAt from SupportInquiry i where i.user.id = :id order by i.createdAt desc",
                userId, "id", "category", "title", "answeredAt", "createdAt"));
        out.put("bans", rows("select b.id, b.reason, b.bannedAt, b.endDate, b.isActive from Ban b where b.user.id = :id order by b.id desc",
                userId, "id", "reason", "bannedAt", "endDate", "active"));
        return out;
    }

    private java.util.List<Map<String, Object>> rows(String jpql, Long id, String... names) {
        try {
            java.util.List<?> list = em.createQuery(jpql).setParameter("id", id).setMaxResults(50).getResultList();
            java.util.List<Map<String, Object>> out = new java.util.ArrayList<>();
            for (Object o : list) {
                Object[] r = (Object[]) o;
                Map<String, Object> m = new LinkedHashMap<>();
                for (int i = 0; i < names.length && i < r.length; i++) m.put(names[i], r[i]);
                out.add(m);
            }
            return out;
        } catch (Exception e) {
            return java.util.List.of();
        }
    }

    @GetMapping("/{userId}/insight")
    @Transactional(readOnly = true)
    public Map<String, Object> insight(@PathVariable Long userId) {
        User u = userRepository.findById(userId).orElseThrow(() -> new EntityNotFoundException("회원을 찾을 수 없습니다."));
        Map<String, Object> out = new LinkedHashMap<>();

        Instant seen = presenceService.lastSeenOf(u.getUsername());
        Map<String, Object> presence = new LinkedHashMap<>();
        presence.put("online", presenceService.isOnline(u.getUsername()));
        presence.put("lastSeenAt", seen == null ? null : seen.toString());
        presence.put("client", presenceService.clientOf(u.getUsername()));
        presence.put("pages", presenceService.pagesOf(u.getUsername()));
        out.put("presence", presence);

        Map<String, Object> account = new LinkedHashMap<>();
        account.put("memberCode", u.getMemberCode());
        account.put("signupDate", u.getSignupDate());
        account.put("signupMethod", u.getUsername() != null && u.getNickname() != null && u.getNickname().startsWith("GoogleUser-") ? "GOOGLE" : null);
        account.put("identityVerified", u.isIdentityVerified());
        account.put("demo", u.isDemo());
        out.put("account", account);

        out.put("logins", loginRecordService.forUser(userId, 30));
        out.put("distinctIps", loginRecordRepository.countDistinctIps(userId));

        return out;
    }

    private long count(String jpql, Long id) {
        try {
            return em.createQuery(jpql, Long.class).setParameter("id", id).getSingleResult();
        } catch (Exception e) {
            return -1;
        }
    }
}
