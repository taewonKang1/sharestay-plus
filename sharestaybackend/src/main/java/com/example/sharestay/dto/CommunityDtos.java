package com.example.sharestay.dto;

import java.time.LocalDateTime;
import java.util.List;

/** 룸메이트 신청, 1:1 문의, 고객 문의, 후기, 계정 관련 요청/응답 */
public final class CommunityDtos {
    private CommunityDtos() {
    }

    // ---------- 룸메이트 신청 ----------
    public record ApplicationCreateRequest(Long roomId, String message, String moveInDate) {
    }

    public record ApplicationStatusRequest(String status, String hostNote) {
    }

    public record ApplicationResponse(Long id, Long roomId, String roomTitle, String roomAddress,
                                      Long applicantId, String applicantNickname, String applicantLifeStyle,
                                      Long hostUserId, String hostNickname,
                                      String message, String moveInDate, String status, String hostNote,
                                      LocalDateTime createdAt, LocalDateTime updatedAt, String roomCode) {
    }

    // ---------- 1:1 문의 ----------
    public record ConversationCreateRequest(Long roomId, String message) {
    }

    public record MessageCreateRequest(String content) {
    }

    public record ConversationResponse(Long id, Long roomId, String roomTitle,
                                       Long guestId, String guestNickname,
                                       Long hostUserId, String hostNickname,
                                       String counterpartNickname, boolean iAmHost,
                                       String lastMessagePreview, LocalDateTime lastMessageAt,
                                       long unreadCount, LocalDateTime createdAt,
                                       String counterpartProfileImageUrl, String roomCode,
                                       boolean support, boolean participant, String postCode) {
    }

    public record MessageResponse(Long id, Long conversationId, Long senderId, String senderNickname,
                                  boolean mine, String content, LocalDateTime createdAt, LocalDateTime readAt,
                                  boolean fromStaff, String staffCode, String aiRisk, boolean canceled) {
    }

    public record UnreadCountResponse(long count) {
    }

    // ---------- 고객 문의 ----------
    public record InquiryCreateRequest(String name, String email, String category, String title, String content) {
    }

    public record InquiryAnswerRequest(String answer) {
    }

    public record InquiryResponse(Long id, Long userId, String name, String email, String category,
                                  String title, String content, String status, String answer,
                                  LocalDateTime answeredAt, LocalDateTime createdAt) {
    }

    // ---------- 후기 ----------
    public record ReviewCreateRequest(Long roomId, Integer rating, String content) {
    }

    public record ReviewResponse(Long id, Long roomId, Long authorId, String authorNickname,
                                 int rating, String content, LocalDateTime createdAt, boolean mine,
                                 String authorProfileImageUrl, boolean hidden, String hiddenReason) {
    }

    public record RoomReviewsResponse(double average, long count, List<ReviewResponse> reviews) {
    }

    public record ReviewEligibilityResponse(boolean canReview, String reason) {
    }

    // ---------- 계정/호스트 ----------
    public record PasswordChangeRequest(String currentPassword, String newPassword) {
    }

    /** 회원 탈퇴: 일반 계정은 password, Google 계정은 confirmText("탈퇴합니다") */
    public record WithdrawRequest(String password, String confirmText) {
    }

    public record HostStatsResponse(Long hostUserId, double ratingAverage, long reviewCount,
                                    Integer responseRate, Integer averageResponseMinutes,
                                    long conversationCount, long pendingApplications) {
    }
}
