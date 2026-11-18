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

        Map<String, Object> activity = new LinkedHashMap<>();
        activity.put("rooms", count("select count(r) from Room r where r.host.user.id = :id", userId));
        activity.put("applications", count("select count(a) from RoommateApplication a where a.applicant.id = :id", userId));
        activity.put("conversations", count("select count(c) from Conversation c where c.guest.id = :id or c.hostUser.id = :id", userId));
        activity.put("messages", count("select count(m) from ChatMessage m where m.sender.id = :id", userId));
        activity.put("reviews", count("select count(r) from RoomReview r where r.author.id = :id", userId));
        activity.put("favorites", count("select count(f) from Favorite f where f.user.id = :id", userId));
        activity.put("inquiries", count("select count(i) from SupportInquiry i where i.user.id = :id", userId));
        activity.put("bans", count("select count(b) from Ban b where b.user.id = :id", userId));
        out.put("activity", activity);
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
