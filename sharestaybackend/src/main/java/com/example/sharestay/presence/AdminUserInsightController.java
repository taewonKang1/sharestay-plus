package com.example.sharestay.presence;

import com.example.sharestay.adminsettings.RoleChangePinService;
import com.example.sharestay.entity.User;
import com.example.sharestay.loginlog.LoginRecordService;
import com.example.sharestay.repository.UserRepository;
import jakarta.persistence.EntityManager;
import jakarta.persistence.EntityNotFoundException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

/**
 * 관리자: 회원 한 명의 접속·활동 정보.
 * 접속 중 여부만 바로 보이고, 접속 환경·IP 이력·활동 내역·대화 내용은 관리자 비밀번호(잠금 해제 키)가 있어야 본다.
 */
@RestController
@RequiredArgsConstructor
@RequestMapping("/api/admin/users")
@PreAuthorize("hasRole('ADMIN')")
public class AdminUserInsightController {

    private static final String UNLOCK = "X-Admin-Unlock";
    private static final int MAX_ROWS = 2000;

    private final UserRepository userRepository;
    private final PresenceService presenceService;
    private final LoginRecordService loginRecordService;
    private final RoleChangePinService pinService;
    private final EntityManager em;
    private final com.example.sharestay.service.ConversationService conversationService;

    /** 비밀번호 없이 보이는 요약: 접속 중 여부, 마지막 활동, 회원번호 */
    @GetMapping("/{userId}/insight")
    @Transactional(readOnly = true)
    public Map<String, Object> insight(@PathVariable Long userId) {
        User u = user(userId);
        Instant seen = presenceService.lastSeenOf(u.getUsername());
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("online", presenceService.isOnline(u.getUsername()));
        out.put("lastSeenAt", seen == null ? null : seen.toString());
        out.put("memberCode", u.getMemberCode());
        out.put("signupMethod", u.getNickname() != null && u.getNickname().startsWith("GoogleUser-") ? "GOOGLE" : null);
        return out;
    }

    /** 접속 환경, 최근 본 페이지, IP·기기 접속 이력, 로그인 기록 */
    @GetMapping("/{userId}/connection")
    @Transactional(readOnly = true)
    public Map<String, Object> connection(@PathVariable Long userId, @RequestHeader(value = UNLOCK, required = false) String unlock) {
        pinService.requireUnlock(unlock);
        User u = user(userId);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("client", presenceService.clientOf(u.getUsername()));
        out.put("pages", presenceService.pagesOf(u.getUsername()));
        out.put("accessHistory", loginRecordService.accessHistory(userId, 200));
        out.put("distinctIps", loginRecordService.distinctIps(userId));
        out.put("logins", loginRecordService.forUser(userId, 100));
        return out;
    }

    /** 활동 내역 전체 (limit 기본 100, 최대 2000) */
    @GetMapping("/{userId}/activity")
    @Transactional(readOnly = true)
    public Map<String, Object> activity(@PathVariable Long userId,
                                        @RequestParam(defaultValue = "100") int limit,
                                        @RequestHeader(value = UNLOCK, required = false) String unlock) {
        pinService.requireUnlock(unlock);
        user(userId);
        int n = Math.max(1, Math.min(limit, MAX_ROWS));
        Map<String, Object> out = new LinkedHashMap<>();

        Map<String, Object> counts = new LinkedHashMap<>();
        counts.put("rooms", count("select count(r) from Room r where r.host.user.id = :id", userId));
        counts.put("applications", count("select count(a) from RoommateApplication a where a.applicant.id = :id", userId));
        counts.put("receivedApplications", count("select count(a) from RoommateApplication a where a.room.host.user.id = :id", userId));
        counts.put("conversations", count("select count(c) from Conversation c where c.guest.id = :id or c.hostUser.id = :id", userId));
        counts.put("messages", count("select count(m) from ChatMessage m where m.sender.id = :id", userId));
        counts.put("reviews", count("select count(r) from RoomReview r where r.author.id = :id", userId));
        counts.put("favorites", count("select count(f) from Favorite f where f.user.id = :id", userId));
        counts.put("inquiries", count("select count(i) from SupportInquiry i where i.user.id = :id", userId));
        counts.put("bans", count("select count(b) from Ban b where b.user.id = :id", userId));
        counts.put("aiConversations", count("select count(c) from AiConversation c where c.userId = :id", userId));
        counts.put("searches", count("select count(l) from SearchLog l where l.userId = :id", userId));
        counts.put("locations", count("select count(l) from LocationLog l where l.userId = :id", userId));
        out.put("counts", counts);
        out.put("limit", n);

        out.put("rooms", rows("select r.id, r.code, r.title, r.address, r.type, r.rentPrice, r.deposit, r.availabilityStatus, r.createdAt, "
                        + "(select count(i) from RoomImage i where i.room = r), r.verified, r.duplicatePhotoSuspect "
                        + "from Room r where r.host.user.id = :id order by r.id desc", userId, n,
                "id", "code", "title", "address", "type", "rentPrice", "deposit", "availabilityStatus", "createdAt", "images", "verified", "duplicateSuspect"));
        out.put("applications", rows("select a.id, a.room.code, a.room.title, a.status, a.message, a.moveInDate, a.hostNote, a.createdAt, a.updatedAt "
                        + "from RoommateApplication a where a.applicant.id = :id order by a.createdAt desc", userId, n,
                "id", "roomCode", "roomTitle", "status", "message", "moveInDate", "hostNote", "createdAt", "updatedAt"));
        out.put("receivedApplications", rows("select a.id, a.room.code, a.room.title, a.applicant.nickname, a.status, a.message, a.moveInDate, a.hostNote, a.createdAt "
                        + "from RoommateApplication a where a.room.host.user.id = :id order by a.createdAt desc", userId, n,
                "id", "roomCode", "roomTitle", "applicantNickname", "status", "message", "moveInDate", "hostNote", "createdAt"));
        // 운영진 1:1 대화는 방이 없으므로 left join
        out.put("conversations", rows("select c.id, r.code, coalesce(r.title, '운영진 1:1 대화'), c.guest.nickname, c.hostUser.nickname, c.lastMessagePreview, c.lastMessageAt, c.createdAt, "
                        + "(select count(m) from ChatMessage m where m.conversation = c), "
                        + "(select count(m) from ChatMessage m where m.conversation = c and m.sender.id = :id), c.support "
                        + "from Conversation c left join c.room r where c.guest.id = :id or c.hostUser.id = :id order by coalesce(c.lastMessageAt, c.createdAt) desc", userId, n,
                "id", "roomCode", "roomTitle", "guestNickname", "hostNickname", "lastMessagePreview", "lastMessageAt", "createdAt", "totalMessages", "sentByUser", "support"));
        out.put("reviews", rows("select r.id, r.room.code, r.room.title, r.rating, r.content, r.createdAt from RoomReview r where r.author.id = :id order by r.createdAt desc",
                userId, n, "id", "roomCode", "roomTitle", "rating", "content", "createdAt"));
        out.put("favorites", rows("select f.id, f.room.code, f.room.title, f.room.address, f.room.rentPrice, f.likedAt from Favorite f where f.user.id = :id order by f.id desc",
                userId, n, "id", "roomCode", "roomTitle", "address", "rentPrice", "likedAt"));
        out.put("inquiries", rows("select i.id, i.category, i.title, i.content, i.answer, i.answeredAt, i.createdAt from SupportInquiry i where i.user.id = :id order by i.createdAt desc",
                userId, n, "id", "category", "title", "content", "answer", "answeredAt", "createdAt"));
        out.put("bans", rows("select b.id, b.reason, b.memo, b.bannedAt, b.endDate, b.isActive from Ban b where b.user.id = :id order by b.id desc",
                userId, n, "id", "reason", "memo", "bannedAt", "endDate", "active"));
        out.put("searches", rows("select l.id, l.createdAt, l.page, l.keyword, l.params, l.resultCount, l.ip from SearchLog l where l.userId = :id order by l.id desc",
                userId, n, "id", "createdAt", "page", "keyword", "params", "resultCount", "ip"));
        out.put("locations", rows("select l.id, l.createdAt, l.page, l.lat, l.lng, l.accuracyM, l.ip from LocationLog l where l.userId = :id order by l.id desc",
                userId, n, "id", "createdAt", "page", "lat", "lng", "accuracyM", "ip"));
        // AI 비서: 대화별 질문 수·토큰·비용 (회원이 지운 대화도 표시)
        out.put("aiConversations", rows("select c.id, c.title, c.createdAt, c.updatedAt, c.deletedAt, "
                        + "(select count(m) from AiChatMessage m where m.conversationId = c.id and m.role = 'user'), "
                        + "(select coalesce(sum(m.inputTokens), 0) from AiChatMessage m where m.conversationId = c.id), "
                        + "(select coalesce(sum(m.outputTokens), 0) from AiChatMessage m where m.conversationId = c.id), "
                        + "(select coalesce(sum(m.costMicros), 0) from AiChatMessage m where m.conversationId = c.id), "
                        + "(select count(f) from AiFile f where f.conversationId = c.id and f.kind = 'INPUT'), "
                        + "(select count(f) from AiFile f where f.conversationId = c.id and f.kind = 'OUTPUT') "
                        + "from AiConversation c where c.userId = :id order by c.updatedAt desc", userId, n,
                "id", "title", "createdAt", "updatedAt", "deletedAt", "questions", "inputTokens", "outputTokens", "costMicros", "attachments", "outputs"));
        Object[] ai = (Object[]) em.createQuery("select count(m), coalesce(sum(m.inputTokens), 0), coalesce(sum(m.outputTokens), 0), "
                        + "coalesce(sum(m.costMicros), 0), max(m.createdAt) from AiChatMessage m, AiConversation c "
                        + "where m.conversationId = c.id and c.userId = :id and m.role = 'assistant'")
                .setParameter("id", userId).getSingleResult();
        Instant dayStart = java.time.LocalDate.now(java.time.ZoneId.of("Asia/Seoul")).atStartOfDay(java.time.ZoneId.of("Asia/Seoul")).toInstant();
        Object[] today = (Object[]) em.createQuery("select count(m), coalesce(sum(m.costMicros), 0) from AiChatMessage m, AiConversation c "
                        + "where m.conversationId = c.id and c.userId = :id and m.role = 'assistant' and m.createdAt >= :since")
                .setParameter("id", userId).setParameter("since", dayStart).getSingleResult();
        Map<String, Object> aiSum = new LinkedHashMap<>();
        aiSum.put("answers", ai[0]);
        aiSum.put("inputTokens", ai[1]);
        aiSum.put("outputTokens", ai[2]);
        aiSum.put("costMicros", ai[3]);
        aiSum.put("lastUsedAt", ai[4]);
        aiSum.put("todayAnswers", today[0]);
        aiSum.put("todayCostMicros", today[1]);
        out.put("aiSummary", List.of(aiSum));
        return out;
    }

    /** AI 비서 대화 하나의 전체 내용 (질문·답변·모델·토큰·비용·도구·첨부/만든 파일) */
    @GetMapping("/{userId}/ai-conversations/{conversationId}")
    @Transactional(readOnly = true)
    public Map<String, Object> aiConversation(@PathVariable Long userId, @PathVariable Long conversationId,
                                              @RequestHeader(value = UNLOCK, required = false) String unlock) {
        pinService.requireUnlock(unlock);
        var c = em.find(com.example.sharestay.ai.AiConversation.class, conversationId);
        if (c == null || !userId.equals(c.getUserId())) throw new EntityNotFoundException("이 회원의 AI 대화가 아닙니다.");
        List<com.example.sharestay.ai.AiChatMessage> ms = em.createQuery(
                        "select m from AiChatMessage m where m.conversationId = :cid order by m.id", com.example.sharestay.ai.AiChatMessage.class)
                .setParameter("cid", conversationId).getResultList();
        Map<Long, Object[]> fileInfo = new java.util.HashMap<>();
        for (Object o : em.createQuery("select f.id, f.name, f.size, f.kind from AiFile f where f.conversationId = :cid")
                .setParameter("cid", conversationId).getResultList()) {
            Object[] r = (Object[]) o;
            fileInfo.put((Long) r[0], r);
        }
        List<Map<String, Object>> rows = new ArrayList<>();
        for (var m : ms) {
            Map<String, Object> v = new LinkedHashMap<>();
            v.put("id", m.getId());
            v.put("role", m.getRole());
            v.put("content", m.getContent());
            v.put("status", m.getStatus());
            v.put("model", m.getModel());
            v.put("inputTokens", m.getInputTokens());
            v.put("outputTokens", m.getOutputTokens());
            v.put("costMicros", m.getCostMicros());
            v.put("tools", m.getTools());
            v.put("skills", m.getSkills());
            v.put("createdAt", m.getCreatedAt());
            v.put("finishedAt", m.getFinishedAt());
            List<Map<String, Object>> fs = new ArrayList<>();
            for (String ids : new String[]{m.getAttachmentIds(), m.getOutputIds()}) {
                if (ids == null || ids.isBlank()) continue;
                for (String id : ids.split(",")) {
                    try {
                        Object[] f = fileInfo.get(Long.parseLong(id.trim()));
                        if (f != null) fs.add(Map.of("id", f[0], "name", f[1], "size", f[2], "kind", f[3]));
                    } catch (NumberFormatException ignored) {
                    }
                }
            }
            v.put("files", fs);
            rows.add(v);
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("id", c.getId());
        out.put("title", c.getTitle());
        out.put("deletedAt", c.getDeletedAt());
        out.put("messages", rows);
        return out;
    }

    /** AI 비서 대화의 첨부·만든 파일 내려받기 */
    @GetMapping("/{userId}/ai-files/{fileId}")
    @Transactional(readOnly = true)
    public org.springframework.http.ResponseEntity<byte[]> aiFile(@PathVariable Long userId, @PathVariable Long fileId,
                                                                  @RequestHeader(value = UNLOCK, required = false) String unlock) {
        pinService.requireUnlock(unlock);
        var f = em.find(com.example.sharestay.ai.AiFile.class, fileId);
        if (f == null || !userId.equals(f.getUserId()) || f.getData() == null) throw new EntityNotFoundException("파일을 찾을 수 없습니다.");
        String enc = java.net.URLEncoder.encode(f.getName(), java.nio.charset.StandardCharsets.UTF_8).replace("+", "%20");
        return org.springframework.http.ResponseEntity.ok()
                .header("Content-Disposition", "attachment; filename*=UTF-8''" + enc)
                .contentType(org.springframework.http.MediaType.APPLICATION_OCTET_STREAM)
                .body(f.getData());
    }

    public record SupportRequest(String message) {}

    /** 관리자 → 회원 1:1 대화 열기 (첫 메시지를 함께 보낼 수 있음). 대화방 id를 돌려준다 */
    @PostMapping("/{userId}/support-conversation")
    public com.example.sharestay.dto.CommunityDtos.ConversationResponse openSupport(@PathVariable Long userId,
                                                                                     @RequestBody(required = false) SupportRequest body) {
        return conversationService.openSupport(userId, body == null ? null : body.message());
    }

    /** 대화방 하나의 전체 메시지 (이 회원이 참여한 대화방만) */
    @GetMapping("/{userId}/conversations/{conversationId}/messages")
    @Transactional(readOnly = true)
    public Map<String, Object> messages(@PathVariable Long userId, @PathVariable Long conversationId,
                                        @RequestHeader(value = UNLOCK, required = false) String unlock) {
        pinService.requireUnlock(unlock);
        user(userId);
        long mine = count("select count(c) from Conversation c where c.id = " + conversationId
                + " and (c.guest.id = :id or c.hostUser.id = :id)", userId);
        if (mine <= 0) throw new EntityNotFoundException("이 회원의 대화방이 아닙니다.");
        List<?> list = em.createQuery("select m.id, m.sender.id, m.sender.nickname, m.content, m.createdAt, m.readAt, m.canceledAt "
                        + "from ChatMessage m where m.conversation.id = :cid order by m.createdAt asc, m.id asc")
                .setParameter("cid", conversationId).setMaxResults(5000).getResultList();
        List<Map<String, Object>> rows = new ArrayList<>();
        for (Object o : list) {
            Object[] r = (Object[]) o;
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", r[0]);
            m.put("byUser", userId.equals(r[1]));
            m.put("sender", r[2]);
            m.put("content", r[3]);
            m.put("createdAt", r[4]);
            m.put("readAt", r[5]);
            m.put("canceledAt", r[6]);
            rows.add(m);
        }
        return Map.of("conversationId", conversationId, "messages", rows);
    }

    private User user(Long id) {
        return userRepository.findById(id).orElseThrow(() -> new EntityNotFoundException("회원을 찾을 수 없습니다."));
    }

    private List<Map<String, Object>> rows(String jpql, Long id, int limit, String... names) {
        List<?> list = em.createQuery(jpql).setParameter("id", id).setMaxResults(limit).getResultList();
        List<Map<String, Object>> out = new ArrayList<>();
        for (Object o : list) {
            Object[] r = (Object[]) o;
            Map<String, Object> m = new LinkedHashMap<>();
            for (int i = 0; i < names.length && i < r.length; i++) m.put(names[i], r[i]);
            out.add(m);
        }
        return out;
    }

    private long count(String jpql, Long id) {
        return em.createQuery(jpql, Long.class).setParameter("id", id).getSingleResult();
    }
}
