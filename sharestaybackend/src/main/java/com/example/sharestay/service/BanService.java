package com.example.sharestay.service;

import com.example.sharestay.dto.BanHistoryResponse;
import com.example.sharestay.dto.BanRequest;
import com.example.sharestay.dto.BanResponse;
import com.example.sharestay.entity.Ban;
import com.example.sharestay.entity.BanHistory;
import com.example.sharestay.entity.User;
import com.example.sharestay.repository.BanHistoryRepository;
import com.example.sharestay.repository.BanRepository;
import com.example.sharestay.repository.UserRepository;
import jakarta.persistence.EntityNotFoundException;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDateTime;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
@lombok.extern.slf4j.Slf4j
@Transactional(readOnly = true)
public class BanService {

    private final BanRepository banRepository;
    private final BanHistoryRepository banHistoryRepository;
    private final UserRepository userRepository;
    private final com.example.sharestay.adminsettings.RoleChangePinService ownerPolicy;

    @Transactional
    public BanResponse banUser(Long userId, BanRequest request) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new EntityNotFoundException("해당 사용자를 찾을 수 없습니다. ID: " + userId));
        if (ownerPolicy.isOwner(user.getUsername())) {
            throw new IllegalArgumentException(ownerPolicy.ownerUsername() + " 계정은 이용 정지할 수 없습니다.");
        }

        ensureReasonPresent(request.getReason());

        Optional<Ban> activeBan = getActiveBanByUserId(userId);
        if (activeBan.isPresent()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "이미 활성 정지 상태입니다. 해제 후 다시 등록하세요.");
        }

        // 기존 ban이 있으면 동일 ban_id를 재활성화, 없으면 새로 생성
        Optional<Ban> existing = findLatestBanByUserId(userId);
        Ban target;
        String action;
        if (existing.isPresent()) {
            target = existing.get();
            target.activate(request.getReason(), request.getExpireAt(), request.getMemo());
            action = "REBAN";
        } else {
            target = Ban.createBan(user, request.getReason(), request.getExpireAt(), request.getMemo());
            action = "CREATE";
        }

        Ban savedBan = banRepository.save(target);
        evictBanCache(userId);
        logHistory(savedBan, user, action, request);
        return BanResponse.from(savedBan);
    }

    @Transactional
    public void unbanUser(Long userId) {
        Ban activeBan = getActiveBanByUserId(userId)
                .orElseThrow(() -> new EntityNotFoundException("해당 사용자에 활성 정지 기록이 없습니다. ID: " + userId));
        activeBan.deactivate();
        banRepository.save(activeBan);
        evictBanCache(userId);
        logHistory(activeBan, activeBan.getUser(), "UNBAN", activeBan.getReason(), activeBan.getEndDate(), activeBan.getMemo());
    }

    /**
     * 개별 정지 ID로 비활성화합니다.
     */
    @Transactional
    public void unbanByBanId(Long banId) {
        Ban ban = banRepository.findById(banId)
                .orElseThrow(() -> new EntityNotFoundException("해당 정지 ID를 찾을 수 없습니다. ID: " + banId));
        if (ban.isActive()) {
            ban.deactivate();
            banRepository.save(ban);
            evictBanCache(ban.getUser().getId());
            logHistory(ban, ban.getUser(), "UNBAN", ban.getReason(), ban.getEndDate(), ban.getMemo());
        }
    }

    @Transactional
    public BanResponse updateBan(Long banId, BanRequest request) {
        Ban ban = banRepository.findById(banId)
                .orElseThrow(() -> new EntityNotFoundException("해당 정지 ID를 찾을 수 없습니다. ID: " + banId));
        ensureReasonPresent(request.getReason());

        Boolean targetActive = request.getActive();
        String action = "UPDATE";

        if (targetActive != null) {
            if (targetActive && !ban.isActive() && isOwnerBan(ban)) {
                throw new IllegalArgumentException(ownerPolicy.ownerUsername() + " 계정은 이용 정지할 수 없습니다.");
            }
            if (targetActive && !ban.isActive()) {
                ban.activate(request.getReason(), request.getExpireAt(), request.getMemo());
                action = "REBAN";
            } else if (!targetActive && ban.isActive()) {
                ban.deactivate();
                ban.update(request.getReason(), request.getExpireAt() != null ? request.getExpireAt() : ban.getEndDate(), request.getMemo());
                action = "UNBAN";
            }
        } else {
            ban.update(request.getReason(), request.getExpireAt(), request.getMemo());
        }

        Ban saved = banRepository.save(ban);
        evictBanCache(ban.getUser().getId());
        logHistory(saved, ban.getUser(), action, request);
        return BanResponse.from(saved);
    }

    @Transactional
    public List<BanResponse> getBanHistory(Long userId) {
        if (!userRepository.existsById(userId)) {
            throw new EntityNotFoundException("해당 사용자를 찾을 수 없습니다. ID: " + userId);
        }
        return banRepository.findByUserId(userId).stream()
                .map(b -> { releaseIfOwner(b); return expireIfNeeded(b); })
                .map(BanResponse::from)
                .collect(Collectors.toList());
    }

    @Transactional
    public List<BanResponse> getAllBans() {
        return banRepository.findAll().stream()
                .map(b -> { releaseIfOwner(b); return expireIfNeeded(b); })
                .map(BanResponse::from)
                .collect(Collectors.toList());
    }

    private final java.util.Map<Long, long[]> bannedCache = new java.util.concurrent.ConcurrentHashMap<>();
    private static final long BAN_CACHE_MS = 30_000;

    /**
     * 요청마다 쓰는 정지 확인. 30초 동안 결과를 보관해 DB 조회를 줄인다.
     * 정지·수정·해제 때 해당 회원 캐시를 바로 지우므로 관리자 조치는 즉시 반영된다.
     */
    @Transactional
    public boolean isBannedCached(Long userId) {
        long now = System.currentTimeMillis();
        long[] hit = bannedCache.get(userId);
        if (hit != null && hit[1] > now) return hit[0] == 1;
        boolean banned = getActiveBanByUserId(userId).isPresent();
        if (bannedCache.size() > 5000) bannedCache.clear();
        bannedCache.put(userId, new long[]{banned ? 1 : 0, now + BAN_CACHE_MS});
        return banned;
    }

    private void evictBanCache(Long userId) {
        if (userId != null) bannedCache.remove(userId);
    }

    @Transactional
    public Optional<Ban> getActiveBanByUserId(Long userId) {
        Optional<Ban> activeBanOpt = banRepository.findFirstByUserIdAndIsActiveTrueOrderByIdDesc(userId);
        if (activeBanOpt.isEmpty()) return Optional.empty();

        Ban activeBan = activeBanOpt.get();
        // 최고 관리자에게 걸린 정지는 확인하는 즉시 풀어 준다 (어떤 경로로 들어왔든 운영 계정이 잠기지 않도록)
        if (releaseIfOwner(activeBan)) return Optional.empty();
        Ban checked = expireIfNeeded(activeBan);
        return checked.isActive() ? Optional.of(checked) : Optional.empty();
    }

    public List<BanHistoryResponse> getBanHistoryLog(Long userId) {
        if (!userRepository.existsById(userId)) {
            throw new EntityNotFoundException("해당 사용자를 찾을 수 없습니다. ID: " + userId);
        }
        return banHistoryRepository.findByUserIdOrderByCreatedAtDesc(userId).stream()
                .map(BanHistoryResponse::from)
                .collect(Collectors.toList());
    }

    private Optional<Ban> findLatestBanByUserId(Long userId) {
        return banRepository.findByUserId(userId).stream()
                .max(Comparator.comparing(Ban::getId));
    }

    private void logHistory(Ban ban, User user, String action, BanRequest request) {
        logHistory(ban, user, action, request.getReason(), request.getExpireAt(), request.getMemo());
    }

    private void logHistory(Ban ban, User user, String action, String reason, LocalDateTime endDate, String memo) {
        BanHistory history = BanHistory.log(ban, user, action, reason, endDate, memo);
        banHistoryRepository.save(history);
    }

    private void ensureReasonPresent(String reason) {
        if (reason == null || reason.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "정지 사유는 필수입니다.");
        }
    }

    /**
     * 정지 기간이 지난 회원을 5분마다 자동으로 해제한다 (이력은 AUTO_EXPIRE).
     * 로그인·요청 때도 기간을 확인하므로 실제 이용 제한은 종료 시각에 바로 풀리고,
     * 이 작업은 관리자 화면 목록을 정리하는 용도다.
     */
    @org.springframework.scheduling.annotation.Scheduled(fixedDelay = 300_000, initialDelay = 20_000)
    @Transactional
    public int releaseExpiredBans() {
        int released = 0;
        // 기간이 끝난 활성 정지만 읽는다 (보통 0건이라 DB 부담이 거의 없음)
        for (Ban ban : banRepository.findByIsActiveTrueAndEndDateBefore(LocalDateTime.now())) {
            boolean wasActive = ban.isActive();
            expireIfNeeded(ban);
            if (wasActive && !ban.isActive()) released++;
        }
        // 최고 관리자에게 걸린 정지도 함께 정리한다
        for (Ban ban : banRepository.findByIsActiveTrueAndUserUsernameIgnoreCase(ownerPolicy.ownerUsername())) {
            if (releaseIfOwner(ban)) released++;
        }
        if (released > 0) log.info("정지 {}건을 자동 해제했습니다.", released);
        return released;
    }

    /** 최근 n일 동안 자동 해제된 기록 (관리자 '자동 해제' 목록) */
    public List<BanHistoryResponse> getAutoReleased(int days) {
        int d = Math.max(1, Math.min(days, 365));
        return banHistoryRepository
                .findByActionAndCreatedAtAfterOrderByCreatedAtDesc("AUTO_EXPIRE", LocalDateTime.now().minusDays(d))
                .stream()
                .map(BanHistoryResponse::from)
                .collect(Collectors.toList());
    }

    private boolean isOwnerBan(Ban ban) {
        return ban.getUser() != null && ownerPolicy.isOwner(ban.getUser().getUsername());
    }

    /**
     * 최고 관리자 계정의 활성 정지를 바로 해제한다 (이력은 AUTO_OWNER_RELEASE).
     * 해제했으면 true.
     */
    private boolean releaseIfOwner(Ban ban) {
        if (!ban.isActive() || !isOwnerBan(ban)) return false;
        // 조건부 해제 쿼리를 먼저 실행한다. 엔티티를 먼저 바꾸면 쿼리 전 flush 로 이미 해제돼 0건이 되고 이력이 빠진다
        int changed = banRepository.deactivateIfActive(ban.getId());
        ban.deactivate();
        if (changed == 1) {
            evictBanCache(ban.getUser().getId());
            logHistory(ban, ban.getUser(), "AUTO_OWNER_RELEASE", ban.getReason(), ban.getEndDate(), ban.getMemo());
            log.warn("최고 관리자 계정에 걸린 정지(ID {})를 자동 해제했습니다.", ban.getId());
        }
        return true;
    }

    /**
     * 만료된 정지는 자동 해제하고 저장까지 처리한다.
     */
    private Ban expireIfNeeded(Ban ban) {
        if (ban.isActive()) {
            LocalDateTime endDate = ban.getEndDate();
            if (endDate != null && endDate.isBefore(LocalDateTime.now())) {
                // 스케줄러와 로그인 확인이 동시에 해제해도 이력은 한 번만 남긴다.
                // 조건부 쿼리를 엔티티 변경보다 먼저 실행해야 한다 (먼저 바꾸면 flush 때문에 항상 0건)
                int changed = banRepository.deactivateIfActive(ban.getId());
                ban.deactivate();
                if (changed == 1) {
                    evictBanCache(ban.getUser().getId());
                    logHistory(ban, ban.getUser(), "AUTO_EXPIRE", ban.getReason(), ban.getEndDate(), ban.getMemo());
                }
            }
        }
        return ban;
    }
}
