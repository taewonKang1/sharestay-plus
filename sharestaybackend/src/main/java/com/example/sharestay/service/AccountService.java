package com.example.sharestay.service;

import com.example.sharestay.dto.CommunityDtos.HostStatsResponse;
import com.example.sharestay.dto.CommunityDtos.PasswordChangeRequest;
import com.example.sharestay.entity.ChatMessage;
import com.example.sharestay.entity.Conversation;
import com.example.sharestay.entity.RoomReview;
import com.example.sharestay.entity.RoommateApplication;
import com.example.sharestay.entity.User;
import com.example.sharestay.repository.ChatMessageRepository;
import com.example.sharestay.repository.ConversationRepository;
import com.example.sharestay.repository.RoomReviewRepository;
import com.example.sharestay.repository.RoommateApplicationRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.util.*;

@Service
@RequiredArgsConstructor
public class AccountService {

    private final CurrentUserService currentUser;
    private final com.example.sharestay.savedsearch.SavedSearchRepository savedSearchRepository;
    private final com.example.sharestay.loginlog.LoginRecordRepository loginRecordRepository;
    private final com.example.sharestay.loginlog.AccessRecordRepository accessRecordRepository;
    private final com.example.sharestay.push.PushSubscriptionRepository pushSubscriptionRepository;
    private final com.example.sharestay.roommate.RoommatePostRepository roommatePostRepository;
    private final PasswordEncoder passwordEncoder;
    private final ConversationRepository conversationRepository;
    private final ChatMessageRepository messageRepository;
    private final RoomReviewRepository reviewRepository;
    private final RoommateApplicationRepository applicationRepository;
    private final com.example.sharestay.repository.UserRepository userRepository;
    private final com.example.sharestay.repository.HostRepository hostRepository;
    private final com.example.sharestay.repository.RoomRepository roomRepository;
    private final com.example.sharestay.repository.FavoriteRepository favoriteRepository;
    private final com.example.sharestay.passwordreset.PasswordResetTokenRepository resetTokenRepository;
    private final com.example.sharestay.adminsettings.RoleChangePinService ownerPolicy;
    private final FirebaseService firebaseService;

    public static final String WITHDRAWN_DOMAIN = "@withdrawn.sharestay";
    static final String GOOGLE_CONFIRM_TEXT = "탈퇴합니다";

    /**
     * 회원 탈퇴. 개인정보(이메일·닉네임·연락처·주소·사진·소개)를 지우고 계정을 '탈퇴한 회원'으로 바꾼다.
     * 상대방의 대화·후기 기록이 깨지지 않도록 행 자체는 남기며, 이후 같은 이메일로 다시 가입할 수 있다.
     * - 일반 계정은 비밀번호, Google 계정은 확인 문구가 필요하다
     * - 등록한 방이 있으면 먼저 방을 삭제해야 한다
     * - 최고 관리자 계정은 탈퇴할 수 없다
     */
    @Transactional
    public void withdraw(com.example.sharestay.dto.CommunityDtos.WithdrawRequest req) {
        User me = currentUser.require();
        if (ownerPolicy.isOwner(me.getUsername())) {
            throw new IllegalArgumentException("최고 관리자 계정은 탈퇴할 수 없습니다.");
        }
        if ("google".equalsIgnoreCase(me.getLoginType())) {
            if (req == null || req.confirmText() == null || !GOOGLE_CONFIRM_TEXT.equals(req.confirmText().trim())) {
                throw new IllegalArgumentException("'" + GOOGLE_CONFIRM_TEXT + "'를 정확히 입력해 주세요.");
            }
        } else if (req == null || req.password() == null || !passwordEncoder.matches(req.password(), me.getPassword())) {
            throw new IllegalArgumentException("비밀번호가 올바르지 않습니다.");
        }
        var host = hostRepository.findByUser(me).orElse(null);
        if (host != null) {
            int rooms = roomRepository.findByHostId(host.getId()).size();
            if (rooms > 0) {
                throw new IllegalArgumentException("등록한 방 " + rooms + "개를 먼저 삭제해 주세요.");
            }
            host.setIntroduction("");
            hostRepository.save(host);
        }

        favoriteRepository.deleteAll(favoriteRepository.findAllByUserId(me.getId()));
        for (RoommateApplication a : applicationRepository.findAllByApplicantIdOrderByCreatedAtDesc(me.getId())) {
            if (RoommateApplication.PENDING.equals(a.getStatus())) a.setStatus(RoommateApplication.CANCELLED);
        }
        resetTokenRepository.deleteAllByUserId(me.getId());
        savedSearchRepository.deleteAll(savedSearchRepository.findByUserIdOrderByIdDesc(me.getId()));
        loginRecordRepository.deleteByUserId(me.getId());
        accessRecordRepository.deleteByUserId(me.getId());
        pushSubscriptionRepository.deleteByUserId(me.getId());
        for (var post : roommatePostRepository.findByAuthorId(me.getId())) post.setStatus(com.example.sharestay.roommate.RoommatePost.DELETED);

        String photo = me.getProfileImageUrl();
        me.setUsername("deleted-" + me.getId() + WITHDRAWN_DOMAIN);
        me.setNickname("탈퇴한 회원 " + me.getId());
        me.setPassword(passwordEncoder.encode(java.util.UUID.randomUUID().toString()));
        me.setLoginType("withdrawn");
        me.setRole("GUEST");
        me.setPhoneNumber("000-0000-0000");
        me.setAddress(null);
        me.setLifeStyle(null);
        me.setProfileImageUrl(null);
        me.setDemoAccount(null);
        userRepository.save(me);
        if (photo != null) {
            try {
                firebaseService.deleteFile(photo);
            } catch (RuntimeException ignored) {
                // 사진 정리 실패는 탈퇴를 막지 않는다
            }
        }
    }

    @Transactional
    public void changePassword(PasswordChangeRequest req) {
        User me = currentUser.require();
        if ("google".equalsIgnoreCase(me.getLoginType())) {
            throw new IllegalArgumentException("Google 로그인 계정은 비밀번호를 변경할 수 없습니다.");
        }
        if (req == null || req.currentPassword() == null
                || !passwordEncoder.matches(req.currentPassword(), me.getPassword())) {
            throw new IllegalArgumentException("현재 비밀번호가 올바르지 않습니다.");
        }
        String next = req.newPassword() == null ? "" : req.newPassword();
        validateNewPassword(next);
        if (passwordEncoder.matches(next, me.getPassword())) {
            throw new IllegalArgumentException("현재 비밀번호와 다른 비밀번호를 입력해 주세요.");
        }
        me.setPassword(passwordEncoder.encode(next));
    }

    /** 비밀번호 규칙: 영문과 숫자를 포함해 8~64자 (변경·재설정 공통) */
    public static void validateNewPassword(String next) {
        if (next == null || next.length() < 8 || next.length() > 64
                || !next.matches(".*[A-Za-z].*") || !next.matches(".*[0-9].*")) {
            throw new IllegalArgumentException("새 비밀번호는 영문과 숫자를 포함해 8~64자로 입력해 주세요.");
        }
    }

    /** 호스트 평점, 문의 응답률, 평균 응답 시간 */
    @Transactional(readOnly = true)
    public HostStatsResponse hostStats(Long hostUserId) {
        List<RoomReview> reviews = reviewRepository.findVisibleByHostUserId(hostUserId);
        double avg = reviews.stream().mapToInt(RoomReview::getRating).average().orElse(0);

        List<Conversation> convs = conversationRepository.findAllByHostUserId(hostUserId);
        Integer responseRate = null;
        Integer avgMinutes = null;
        if (!convs.isEmpty()) {
            List<Long> ids = convs.stream().map(Conversation::getId).toList();
            Map<Long, List<ChatMessage>> byConv = new HashMap<>();
            for (ChatMessage m : messageRepository.findAllByConversationIdInOrderByCreatedAtAsc(ids)) {
                byConv.computeIfAbsent(m.getConversation().getId(), k -> new ArrayList<>()).add(m);
            }
            int asked = 0, replied = 0;
            long totalMinutes = 0;
            for (List<ChatMessage> msgs : byConv.values()) {
                ChatMessage firstGuest = msgs.stream()
                        .filter(m -> !m.getSender().getId().equals(hostUserId)).findFirst().orElse(null);
                if (firstGuest == null) continue;
                asked++;
                Optional<ChatMessage> reply = msgs.stream()
                        .filter(m -> m.getSender().getId().equals(hostUserId)
                                && !m.getCreatedAt().isBefore(firstGuest.getCreatedAt()))
                        .findFirst();
                if (reply.isPresent()) {
                    replied++;
                    totalMinutes += Duration.between(firstGuest.getCreatedAt(), reply.get().getCreatedAt()).toMinutes();
                }
            }
            if (asked > 0) responseRate = (int) Math.round(replied * 100.0 / asked);
            if (replied > 0) avgMinutes = (int) (totalMinutes / replied);
        }

        long pending = 0;
        Optional<User> me = currentUser.find();
        if (me.isPresent() && me.get().getId().equals(hostUserId)) {
            pending = applicationRepository.findReceivedByHostUserId(hostUserId).stream()
                    .filter(a -> RoommateApplication.PENDING.equals(a.getStatus())).count();
        }
        return new HostStatsResponse(hostUserId, Math.round(avg * 10) / 10.0, reviews.size(),
                responseRate, avgMinutes, convs.size(), pending);
    }
}
