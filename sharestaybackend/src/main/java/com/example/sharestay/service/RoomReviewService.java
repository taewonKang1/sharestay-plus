package com.example.sharestay.service;

import com.example.sharestay.dto.CommunityDtos.*;
import com.example.sharestay.entity.Room;
import com.example.sharestay.entity.RoomReview;
import com.example.sharestay.entity.RoommateApplication;
import com.example.sharestay.entity.User;
import com.example.sharestay.repository.RoomRepository;
import com.example.sharestay.repository.RoomReviewRepository;
import com.example.sharestay.repository.RoommateApplicationRepository;
import jakarta.persistence.EntityNotFoundException;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Optional;

@Service
@RequiredArgsConstructor
public class RoomReviewService {

    private final RoomReviewRepository reviewRepository;
    private final RoomRepository roomRepository;
    private final RoommateApplicationRepository applicationRepository;
    private final CurrentUserService currentUser;

    @Transactional(readOnly = true)
    public RoomReviewsResponse forRoom(Long roomId) {
        Optional<User> me = currentUser.find();
        boolean admin = currentUser.isAdmin();
        Long myId = me.map(User::getId).orElse(null);
        List<RoomReview> all = reviewRepository.findAllByRoomIdOrderByCreatedAtDesc(roomId);
        // 평점·개수는 보이는 후기로만 계산. 가린 후기는 운영진과 작성자 본인에게만 (가렸다는 표시와 함께)
        List<RoomReview> visible = all.stream().filter(r -> !r.isHiddenByAdmin()).toList();
        List<RoomReview> shown = all.stream()
                .filter(r -> !r.isHiddenByAdmin() || admin || (myId != null && r.getAuthor().getId().equals(myId)))
                .toList();
        double avg = visible.stream().mapToInt(RoomReview::getRating).average().orElse(0);
        return new RoomReviewsResponse(Math.round(avg * 10) / 10.0, visible.size(),
                shown.stream().map(r -> toResponse(r, me.orElse(null))).toList());
    }

    @Transactional(readOnly = true)
    public ReviewEligibilityResponse eligibility(Long roomId) {
        User me = currentUser.require();
        Room room = roomRepository.findById(roomId)
                .orElseThrow(() -> new EntityNotFoundException("방을 찾을 수 없습니다."));
        return check(room, me);
    }

    private ReviewEligibilityResponse check(Room room, User me) {
        User owner = RoommateApplicationService.ownerOf(room);
        if (owner != null && owner.getId().equals(me.getId())) {
            return new ReviewEligibilityResponse(false, "본인이 등록한 방에는 후기를 남길 수 없습니다.");
        }
        if (reviewRepository.existsByRoomIdAndAuthorId(room.getId(), me.getId())) {
            return new ReviewEligibilityResponse(false, "이미 후기를 작성했습니다.");
        }
        if (!applicationRepository.existsByRoomIdAndApplicantIdAndStatus(room.getId(), me.getId(),
                RoommateApplication.ACCEPTED)) {
            return new ReviewEligibilityResponse(false, "입주 신청이 수락된 사용자만 후기를 남길 수 있습니다.");
        }
        return new ReviewEligibilityResponse(true, null);
    }

    @Transactional
    public ReviewResponse create(ReviewCreateRequest req) {
        User me = currentUser.require();
        if (req == null || req.roomId() == null) throw new IllegalArgumentException("방 정보가 없습니다.");
        Room room = roomRepository.findById(req.roomId())
                .orElseThrow(() -> new EntityNotFoundException("방을 찾을 수 없습니다."));
        ReviewEligibilityResponse ok = check(room, me);
        if (!ok.canReview()) throw new IllegalArgumentException(ok.reason());
        int rating = req.rating() == null ? 0 : req.rating();
        if (rating < 1 || rating > 5) throw new IllegalArgumentException("별점은 1~5점 사이로 선택해 주세요.");
        RoomReview r = new RoomReview();
        r.setRoom(room);
        r.setAuthor(me);
        r.setRating(rating);
        r.setContent(CurrentUserService.clean(req.content(), 1000, "후기 내용", true));
        return toResponse(reviewRepository.save(r), me);
    }

    @Transactional
    public void delete(Long id) {
        User me = currentUser.require();
        RoomReview r = reviewRepository.findById(id)
                .orElseThrow(() -> new EntityNotFoundException("후기를 찾을 수 없습니다."));
        if (!r.getAuthor().getId().equals(me.getId()) && !currentUser.isAdmin()) {
            throw new AccessDeniedException("not the author");
        }
        reviewRepository.delete(r);
    }

    private static ReviewResponse toResponse(RoomReview r, User me) {
        return new ReviewResponse(r.getId(), r.getRoom().getId(), r.getAuthor().getId(),
                r.getAuthor().getNickname(), r.getRating(), r.getContent(), r.getCreatedAt(),
                me != null && r.getAuthor().getId().equals(me.getId()),
                r.getAuthor().getProfileImageUrl(), r.isHiddenByAdmin(),
                r.isHiddenByAdmin() ? r.getHiddenReason() : null);
    }
}
