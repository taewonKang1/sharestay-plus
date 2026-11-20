package com.example.sharestay.service;

import com.example.sharestay.dto.CommunityDtos.ApplicationCreateRequest;
import com.example.sharestay.dto.CommunityDtos.ApplicationResponse;
import com.example.sharestay.dto.CommunityDtos.ApplicationStatusRequest;
import com.example.sharestay.entity.Room;
import com.example.sharestay.entity.RoommateApplication;
import com.example.sharestay.entity.User;
import com.example.sharestay.repository.RoomRepository;
import com.example.sharestay.repository.RoommateApplicationRepository;
import jakarta.persistence.EntityNotFoundException;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Optional;

import static com.example.sharestay.entity.RoommateApplication.*;

@Service
@RequiredArgsConstructor
public class RoommateApplicationService {

    private final RoommateApplicationRepository applicationRepository;
    private final RoomRepository roomRepository;
    private final CurrentUserService currentUser;
    private final com.example.sharestay.push.Notifier notifier;
    private final com.example.sharestay.moderation.BlockService blockService;

    static User ownerOf(Room room) {
        return room.getHost() != null ? room.getHost().getUser() : null;
    }

    @Transactional
    public ApplicationResponse apply(ApplicationCreateRequest req) {
        User me = currentUser.require();
        if (req == null || req.roomId() == null) throw new IllegalArgumentException("방 정보가 없습니다.");
        Room room = roomRepository.findById(req.roomId())
                .orElseThrow(() -> new EntityNotFoundException("방을 찾을 수 없습니다."));
        User owner = ownerOf(room);
        if (owner != null && owner.getId().equals(me.getId())) {
            throw new IllegalArgumentException("본인이 등록한 방에는 신청할 수 없습니다.");
        }
        if (room.isHiddenByAdmin()) throw new EntityNotFoundException("방을 찾을 수 없습니다.");
        if (owner != null) {
            if (blockService.hasBlocked(owner.getId(), me.getId())) {
                throw new IllegalArgumentException("이 방에는 입주 신청을 보낼 수 없어요.");
            }
            if (blockService.hasBlocked(me.getId(), owner.getId())) {
                throw new IllegalArgumentException("차단한 사용자의 방이에요. 차단을 풀면 신청할 수 있어요.");
            }
        }
        if (applicationRepository.existsByRoomIdAndApplicantIdAndStatus(room.getId(), me.getId(), PENDING)
                || applicationRepository.existsByRoomIdAndApplicantIdAndStatus(room.getId(), me.getId(), ACCEPTED)) {
            throw new IllegalArgumentException("이미 신청한 방입니다. 신청 내역에서 상태를 확인해 주세요.");
        }
        RoommateApplication app = new RoommateApplication();
        app.setRoom(room);
        app.setApplicant(me);
        app.setMessage(CurrentUserService.clean(req.message(), 1000, "자기소개 및 신청 메시지", true));
        app.setMoveInDate(CurrentUserService.clean(req.moveInDate(), 100, "희망 입주 시기", false));
        app.setStatus(PENDING);
        RoommateApplication saved = applicationRepository.save(app);
        if (owner != null) {
            notifier.notifyUser(owner.getId(), "새 룸메이트 지원",
                    me.getNickname() + "님이 '" + room.getTitle() + "'에 지원했어요.", "/profile?section=roommate", "app-" + saved.getId());
        }
        return toResponse(saved);
    }

    @Transactional(readOnly = true)
    public List<ApplicationResponse> mine() {
        User me = currentUser.require();
        return applicationRepository.findAllByApplicantIdOrderByCreatedAtDesc(me.getId())
                .stream().map(this::toResponse).toList();
    }

    @Transactional(readOnly = true)
    public List<ApplicationResponse> received() {
        User me = currentUser.require();
        return applicationRepository.findReceivedByHostUserId(me.getId())
                .stream().map(this::toResponse).toList();
    }

    @Transactional(readOnly = true)
    public Optional<ApplicationResponse> mineForRoom(Long roomId) {
        User me = currentUser.require();
        return applicationRepository.findFirstByRoomIdAndApplicantIdOrderByCreatedAtDesc(roomId, me.getId())
                .map(this::toResponse);
    }

    @Transactional
    public ApplicationResponse changeStatus(Long id, ApplicationStatusRequest req) {
        User me = currentUser.require();
        RoommateApplication app = applicationRepository.findById(id)
                .orElseThrow(() -> new EntityNotFoundException("신청을 찾을 수 없습니다."));
        String target = req == null || req.status() == null ? "" : req.status().trim().toUpperCase();
        User owner = ownerOf(app.getRoom());
        boolean isOwner = owner != null && owner.getId().equals(me.getId());
        boolean isApplicant = app.getApplicant().getId().equals(me.getId());

        if (!PENDING.equals(app.getStatus())) {
            throw new IllegalArgumentException("이미 처리된 신청입니다.");
        }
        switch (target) {
            case ACCEPTED, REJECTED -> {
                if (!isOwner && !currentUser.isAdmin()) throw new AccessDeniedException("not the room owner");
                app.setHostNote(CurrentUserService.clean(req.hostNote(), 500, "메모", false));
            }
            case CANCELLED -> {
                if (!isApplicant) throw new AccessDeniedException("not the applicant");
            }
            default -> throw new IllegalArgumentException("변경할 수 없는 상태입니다.");
        }
        app.setStatus(target);
        String roomTitle = app.getRoom().getTitle();
        switch (target) {
            case ACCEPTED -> notifier.notifyUser(app.getApplicant().getId(), "지원이 수락됐어요 🎉",
                    "'" + roomTitle + "' 호스트가 지원을 수락했어요. 입주 준비를 시작하세요.", "/move-in/" + app.getId(), "app-" + app.getId());
            case REJECTED -> notifier.notifyUser(app.getApplicant().getId(), "지원 결과 안내",
                    "'" + roomTitle + "' 지원이 이번에는 어렵다는 답을 받았어요.", "/profile?section=reservations", "app-" + app.getId());
            case CANCELLED -> { if (owner != null) notifier.notifyUser(owner.getId(), "지원 취소",
                    app.getApplicant().getNickname() + "님이 '" + roomTitle + "' 지원을 취소했어요.", "/profile?section=roommate", "app-" + app.getId()); }
            default -> { }
        }
        return toResponse(app);
    }

    ApplicationResponse toResponse(RoommateApplication a) {
        Room room = a.getRoom();
        User owner = ownerOf(room);
        User applicant = a.getApplicant();
        return new ApplicationResponse(a.getId(), room.getId(), room.getTitle(), room.getAddress(),
                applicant.getId(), applicant.getNickname(), applicant.getLifeStyle(),
                owner != null ? owner.getId() : null, owner != null ? owner.getNickname() : null,
                a.getMessage(), a.getMoveInDate(), a.getStatus(), a.getHostNote(),
                a.getCreatedAt(), a.getUpdatedAt(), room.getCode());
    }
}
