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
    private final PasswordEncoder passwordEncoder;
    private final ConversationRepository conversationRepository;
    private final ChatMessageRepository messageRepository;
    private final RoomReviewRepository reviewRepository;
    private final RoommateApplicationRepository applicationRepository;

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
        List<RoomReview> reviews = reviewRepository.findAllByHostUserId(hostUserId);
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
