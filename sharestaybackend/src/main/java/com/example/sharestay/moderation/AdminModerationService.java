package com.example.sharestay.moderation;

import com.example.sharestay.entity.Room;
import com.example.sharestay.entity.RoomReview;
import com.example.sharestay.entity.User;
import com.example.sharestay.repository.RoomRepository;
import com.example.sharestay.repository.RoomReviewRepository;
import com.example.sharestay.roommate.RoommatePost;
import com.example.sharestay.roommate.RoommatePostRepository;
import com.example.sharestay.service.CurrentUserService;
import com.example.sharestay.service.RoomListCache;
import com.example.sharestay.service.RoomReviewService;
import com.example.sharestay.service.RoomService;
import jakarta.persistence.EntityNotFoundException;
import java.util.LinkedHashMap;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** 운영진: 방·룸메이트 글·후기 가리기/다시 보이기/삭제와 콘텐츠 관리 목록 */
@Service
@RequiredArgsConstructor
public class AdminModerationService {

    public static final String ROOM = "room", POST = "roommate-post", REVIEW = "review";

    private final RoomRepository roomRepository;
    private final RoommatePostRepository postRepository;
    private final RoomReviewRepository reviewRepository;
    private final RoomService roomService;
    private final RoomReviewService reviewService;
    private final RoomListCache roomListCache;
    private final CurrentUserService currentUser;

    private User requireAdmin() {
        if (!currentUser.isAdmin()) throw new AccessDeniedException("admin only");
        return currentUser.require();
    }

    @Transactional
    public Map<String, Object> setHidden(String type, String key, boolean hide, String reasonIn) {
        User admin = requireAdmin();
        String reason = CurrentUserService.clean(reasonIn, 300, "사유", false);
        Map<String, Object> out = new LinkedHashMap<>();
        switch (normalize(type)) {
            case ROOM -> {
                Room r = room(key);
                r.applyHidden(hide, reason, admin.getId());
                roomListCache.invalidate();
                out.put("id", r.getId());
                out.put("code", r.getCode());
            }
            case POST -> {
                RoommatePost p = post(key);
                p.applyHidden(hide, reason, admin.getId());
                out.put("id", p.getId());
                out.put("code", p.getCode());
            }
            default -> {
                RoomReview rv = review(key);
                rv.applyHidden(hide, reason, admin.getId());
                out.put("id", rv.getId());
            }
        }
        out.put("hidden", hide);
        out.put("hiddenReason", hide ? reason : null);
        return out;
    }

    @Transactional
    public void delete(String type, String key) {
        requireAdmin();
        switch (normalize(type)) {
            case ROOM -> roomService.deleteRoom(room(key).getId());
            case POST -> post(key).setStatus(RoommatePost.DELETED);
            default -> reviewService.delete(review(key).getId());
        }
    }

    @Transactional(readOnly = true)
    public Map<String, Object> list(String type, String qIn, boolean hiddenOnly, int page, int size) {
        requireAdmin();
        String q = qIn == null || qIn.isBlank() ? null : qIn.trim();
        if (q != null && q.length() > 60) q = q.substring(0, 60);
        PageRequest pr = PageRequest.of(Math.max(0, page), Math.max(1, Math.min(size, 100)), Sort.by(Sort.Direction.DESC, "id"));
        Page<Map<String, Object>> result = switch (normalize(type)) {
            case ROOM -> roomRepository.searchForAdmin(q, hiddenOnly, pr).map(AdminModerationService::roomRow);
            case POST -> postRepository.searchForAdmin(q, hiddenOnly, pr).map(AdminModerationService::postRow);
            default -> reviewRepository.searchForAdmin(q, hiddenOnly, pr).map(AdminModerationService::reviewRow);
        };
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("items", result.getContent());
        out.put("total", result.getTotalElements());
        out.put("page", result.getNumber());
        out.put("totalPages", result.getTotalPages());
        return out;
    }

    private static Map<String, Object> roomRow(Room r) {
        Map<String, Object> m = base(r.getId(), r.isHiddenByAdmin(), r.getHiddenReason(), r.getHiddenAt());
        m.put("code", r.getCode());
        m.put("title", r.getTitle());
        m.put("subtitle", r.getAddress());
        User host = r.getHost() != null ? r.getHost().getUser() : null;
        m.put("authorId", host == null ? null : host.getId());
        m.put("authorNickname", host == null ? null : host.getNickname());
        m.put("createdAt", r.getCreatedAt());
        m.put("link", "/rooms/" + (r.getCode() != null ? r.getCode() : r.getId()));
        return m;
    }

    private static Map<String, Object> postRow(RoommatePost p) {
        Map<String, Object> m = base(p.getId(), p.isHiddenByAdmin(), p.getHiddenReason(), p.getHiddenAt());
        m.put("code", p.getCode());
        m.put("title", p.getTitle());
        m.put("subtitle", RoommatePost.OPEN.equals(p.getStatus()) ? "모집 중" : "마감");
        m.put("authorId", p.getAuthor().getId());
        m.put("authorNickname", p.getAuthor().getNickname());
        m.put("createdAt", p.getCreatedAt());
        m.put("link", "/roommates/" + (p.getCode() != null ? p.getCode() : p.getId()));
        return m;
    }

    private static Map<String, Object> reviewRow(RoomReview r) {
        Map<String, Object> m = base(r.getId(), r.isHiddenByAdmin(), r.getHiddenReason(), r.getHiddenAt());
        String content = r.getContent() == null ? "" : r.getContent();
        m.put("title", content.length() > 80 ? content.substring(0, 80) + "…" : content);
        m.put("subtitle", "★" + r.getRating() + " · " + r.getRoom().getTitle());
        m.put("authorId", r.getAuthor().getId());
        m.put("authorNickname", r.getAuthor().getNickname());
        m.put("createdAt", r.getCreatedAt());
        Room room = r.getRoom();
        m.put("link", "/rooms/" + (room.getCode() != null ? room.getCode() : room.getId()));
        return m;
    }

    private static Map<String, Object> base(Long id, boolean hidden, String reason, Object hiddenAt) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", id);
        m.put("hidden", hidden);
        m.put("hiddenReason", reason);
        m.put("hiddenAt", hiddenAt);
        return m;
    }

    private static String normalize(String type) {
        String t = type == null ? "" : type.trim().toLowerCase();
        return switch (t) {
            case ROOM, "rooms" -> ROOM;
            case POST, "roommate-posts", "post", "posts" -> POST;
            case REVIEW, "reviews" -> REVIEW;
            default -> throw new IllegalArgumentException("알 수 없는 종류입니다: room, roommate-post, review 중 하나를 써 주세요.");
        };
    }

    private Room room(String key) {
        String k = key == null ? "" : key.trim();
        var found = k.matches("\\d{1,18}") ? roomRepository.findById(Long.parseLong(k)) : roomRepository.findByCode(k.toUpperCase());
        return found.orElseThrow(() -> new EntityNotFoundException("방을 찾을 수 없습니다."));
    }

    private RoommatePost post(String key) {
        String k = key == null ? "" : key.trim();
        var found = k.matches("\\d{1,18}") ? postRepository.findById(Long.parseLong(k)) : postRepository.findByCode(k.toUpperCase());
        RoommatePost p = found.orElseThrow(() -> new EntityNotFoundException("글을 찾을 수 없습니다."));
        if (RoommatePost.DELETED.equals(p.getStatus())) throw new EntityNotFoundException("글을 찾을 수 없습니다.");
        return p;
    }

    private RoomReview review(String key) {
        String k = key == null ? "" : key.trim();
        if (!k.matches("\\d{1,18}")) throw new EntityNotFoundException("후기를 찾을 수 없습니다.");
        return reviewRepository.findById(Long.parseLong(k)).orElseThrow(() -> new EntityNotFoundException("후기를 찾을 수 없습니다."));
    }
}
