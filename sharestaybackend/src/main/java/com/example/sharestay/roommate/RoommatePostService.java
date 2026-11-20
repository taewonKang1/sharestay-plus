package com.example.sharestay.roommate;

import com.example.sharestay.dto.CommunityDtos.ConversationResponse;
import com.example.sharestay.entity.User;
import com.example.sharestay.service.ConversationService;
import com.example.sharestay.service.CurrentUserService;
import jakarta.persistence.EntityNotFoundException;
import java.time.LocalDateTime;
import java.util.Arrays;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class RoommatePostService {

    private static final int MAX_OPEN_PER_USER = 3;
    private static final Set<String> GENDERS = Set.of("", "MALE", "FEMALE", "ANY");

    private final RoommatePostRepository repository;
    private final CurrentUserService currentUser;
    private final ConversationService conversationService;
    private final com.example.sharestay.moderation.PersonalFilterService personalFilter;

    public record PostRequest(String kind, String title, String intro, List<String> regions, Integer budgetMin,
                              Integer budgetMax, String moveIn, Integer stayMonths, String myGender, String myAge,
                              String preferredGender, List<String> lifestyle) {}

    public record PostResponse(Long id, String code, String kind, String title, String intro, List<String> regions,
                               Integer budgetMin, Integer budgetMax, String moveIn, Integer stayMonths, String myGender,
                               String myAge, String preferredGender, List<String> lifestyle, String status,
                               Long authorId, String authorNickname, String authorProfileImageUrl, String authorLifestyle,
                               boolean mine, LocalDateTime createdAt, LocalDateTime updatedAt,
                               boolean hidden, String hiddenReason) {}

    @Transactional(readOnly = true)
    public List<PostResponse> listOpen() {
        Long me = currentUser.find().map(User::getId).orElse(null);
        // 로그인 회원: 차단한 사용자의 글은 뺀다
        var filter = personalFilter.current();
        return repository.findOpen().stream()
                .filter(p -> !filter.hidesAuthor(p.getAuthor().getId()))
                .map(p -> toResponse(p, me)).toList();
    }

    @Transactional(readOnly = true)
    public List<PostResponse> mine() {
        User me = currentUser.require();
        return repository.findMine(me.getId()).stream().map(p -> toResponse(p, me.getId())).toList();
    }

    @Transactional(readOnly = true)
    public PostResponse get(String key) {
        RoommatePost p = load(key);
        Long me = currentUser.find().map(User::getId).orElse(null);
        boolean privileged = (me != null && p.getAuthor().getId().equals(me)) || currentUser.isAdmin();
        // 운영진이 가린 글은 작성자 본인과 운영진만 볼 수 있다
        boolean canSee = privileged || (RoommatePost.OPEN.equals(p.getStatus()) && !p.isHiddenByAdmin());
        if (!canSee || RoommatePost.DELETED.equals(p.getStatus())) throw new EntityNotFoundException("글을 찾을 수 없습니다.");
        return toResponse(p, me);
    }

    @Transactional
    public PostResponse create(PostRequest req) {
        User me = currentUser.require();
        if (repository.countByAuthorIdAndStatus(me.getId(), RoommatePost.OPEN) >= MAX_OPEN_PER_USER) {
            throw new IllegalArgumentException("모집 중인 글은 " + MAX_OPEN_PER_USER + "개까지 올릴 수 있어요. 예전 글을 마감한 뒤 올려 주세요.");
        }
        RoommatePost p = new RoommatePost();
        p.setAuthor(me);
        apply(p, req);
        return toResponse(repository.save(p), me.getId());
    }

    @Transactional
    public PostResponse update(String key, PostRequest req) {
        User me = currentUser.require();
        RoommatePost p = ownPost(key, me);
        apply(p, req);
        return toResponse(repository.save(p), me.getId());
    }

    @Transactional
    public PostResponse setStatus(String key, String status) {
        User me = currentUser.require();
        RoommatePost p = ownPost(key, me);
        String s = status == null ? "" : status.trim().toUpperCase();
        if (!Set.of(RoommatePost.OPEN, RoommatePost.CLOSED, RoommatePost.DELETED).contains(s)) throw new IllegalArgumentException("바꿀 수 없는 상태입니다.");
        if (RoommatePost.OPEN.equals(s) && !RoommatePost.OPEN.equals(p.getStatus())
                && repository.countByAuthorIdAndStatus(p.getAuthor().getId(), RoommatePost.OPEN) >= MAX_OPEN_PER_USER) {
            throw new IllegalArgumentException("모집 중인 글은 " + MAX_OPEN_PER_USER + "개까지예요.");
        }
        p.setStatus(s);
        return toResponse(repository.save(p), me.getId());
    }

    @Transactional
    public ConversationResponse contact(String key, String message) {
        RoommatePost p = load(key);
        if (p.isHiddenByAdmin() || RoommatePost.DELETED.equals(p.getStatus())) throw new EntityNotFoundException("글을 찾을 수 없습니다.");
        if (!RoommatePost.OPEN.equals(p.getStatus())) throw new IllegalArgumentException("모집이 끝난 글이에요.");
        return conversationService.openForPost(p, message);
    }

    /** 탈퇴: 글을 지운 것으로 표시 (대화 기록은 유지) */
    @Transactional
    public void hideAllOf(Long userId) {
        for (RoommatePost p : repository.findByAuthorId(userId)) {
            p.setStatus(RoommatePost.DELETED);
        }
    }

    private RoommatePost ownPost(String key, User me) {
        RoommatePost p = load(key);
        if (!p.getAuthor().getId().equals(me.getId()) && !currentUser.isAdmin()) throw new AccessDeniedException("not the author");
        if (RoommatePost.DELETED.equals(p.getStatus())) throw new EntityNotFoundException("글을 찾을 수 없습니다.");
        return p;
    }

    private RoommatePost load(String key) {
        if (key == null) throw new EntityNotFoundException("글을 찾을 수 없습니다.");
        var found = com.example.sharestay.publiccode.PublicCode.looksLike(key, 'P')
                ? repository.findByCode(key.toUpperCase())
                : key.matches("\\d{1,18}") ? repository.findById(Long.parseLong(key)) : java.util.Optional.<RoommatePost>empty();
        return found.orElseThrow(() -> new EntityNotFoundException("글을 찾을 수 없습니다."));
    }

    private void apply(RoommatePost p, PostRequest r) {
        if (r == null) throw new IllegalArgumentException("글 내용이 없습니다.");
        String kind = r.kind() == null ? "" : r.kind().trim().toUpperCase();
        if (!Set.of(RoommatePost.TOGETHER, RoommatePost.NEED_ROOM).contains(kind)) throw new IllegalArgumentException("글 종류를 골라 주세요.");
        p.setKind(kind);
        p.setTitle(CurrentUserService.clean(r.title(), 100, "제목", true));
        String intro = CurrentUserService.clean(r.intro(), 2000, "자기소개", true);
        if (intro.length() < 20) throw new IllegalArgumentException("자기소개를 20자 이상 써 주세요.");
        p.setIntro(intro);
        p.setRegions(joinTags(r.regions(), 5, 30, 300));
        Integer min = clampMoney(r.budgetMin()), max = clampMoney(r.budgetMax());
        if (min != null && max != null && min > max) { Integer t = min; min = max; max = t; }
        p.setBudgetMin(min);
        p.setBudgetMax(max);
        p.setMoveIn(CurrentUserService.clean(r.moveIn(), 40, "입주 시기", false));
        p.setStayMonths(r.stayMonths() == null ? null : Math.max(1, Math.min(r.stayMonths(), 60)));
        p.setMyGender(gender(r.myGender()));
        p.setMyAge(CurrentUserService.clean(r.myAge(), 20, "연령대", false));
        p.setPreferredGender(gender(r.preferredGender()));
        p.setLifestyle(joinTags(r.lifestyle(), 12, 20, 500));
    }

    private static String gender(String g) {
        String v = g == null ? "" : g.trim().toUpperCase();
        if (!GENDERS.contains(v)) throw new IllegalArgumentException("성별 값이 올바르지 않습니다.");
        return v.isEmpty() ? null : v;
    }

    private static Integer clampMoney(Integer v) {
        return v == null ? null : Math.max(0, Math.min(v, 10_000_000));
    }

    private static String joinTags(List<String> list, int maxCount, int maxLen, int maxTotal) {
        if (list == null) return null;
        String joined = list.stream().filter(s -> s != null && !s.isBlank()).map(String::trim)
                .map(s -> s.replace(",", " ")).map(s -> s.length() > maxLen ? s.substring(0, maxLen) : s)
                .distinct().limit(maxCount).collect(Collectors.joining(","));
        if (joined.isEmpty()) return null;
        return joined.length() > maxTotal ? joined.substring(0, maxTotal) : joined;
    }

    private static List<String> split(String v) {
        return v == null || v.isBlank() ? List.of() : Arrays.stream(v.split(",")).map(String::trim).filter(s -> !s.isEmpty()).toList();
    }

    private static PostResponse toResponse(RoommatePost p, Long me) {
        User a = p.getAuthor();
        return new PostResponse(p.getId(), p.getCode(), p.getKind(), p.getTitle(), p.getIntro(), split(p.getRegions()),
                p.getBudgetMin(), p.getBudgetMax(), p.getMoveIn(), p.getStayMonths(), p.getMyGender(), p.getMyAge(),
                p.getPreferredGender(), split(p.getLifestyle()), p.getStatus(), a.getId(), a.getNickname(),
                a.getProfileImageUrl(), a.getLifeStyle(), me != null && me.equals(a.getId()), p.getCreatedAt(), p.getUpdatedAt(),
                p.isHiddenByAdmin(), p.isHiddenByAdmin() ? p.getHiddenReason() : null);
    }
}
