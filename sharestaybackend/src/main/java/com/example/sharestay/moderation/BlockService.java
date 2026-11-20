package com.example.sharestay.moderation;

import com.example.sharestay.entity.User;
import com.example.sharestay.repository.UserRepository;
import com.example.sharestay.service.CurrentUserService;
import jakarta.persistence.EntityNotFoundException;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** 회원 차단: 차단한 사용자의 방·글이 내 목록에서 빠지고, 서로 새 메시지·입주 신청을 보낼 수 없다 */
@Service
@RequiredArgsConstructor
public class BlockService {

    private final UserBlockRepository blockRepository;
    private final UserRepository userRepository;
    private final CurrentUserService currentUser;

    public record BlockedUserResponse(Long userId, String nickname, String profileImageUrl, LocalDateTime createdAt) {}

    @Transactional(readOnly = true)
    public List<BlockedUserResponse> list() {
        User me = currentUser.require();
        List<UserBlock> blocks = blockRepository.findAllByBlockerIdOrderByCreatedAtDesc(me.getId());
        Map<Long, User> users = userRepository.findAllById(blocks.stream().map(UserBlock::getBlockedId).toList())
                .stream().collect(Collectors.toMap(User::getId, Function.identity()));
        return blocks.stream().map(b -> {
            User u = users.get(b.getBlockedId());
            return new BlockedUserResponse(b.getBlockedId(), u == null ? "탈퇴한 사용자" : u.getNickname(),
                    u == null ? null : u.getProfileImageUrl(), b.getCreatedAt());
        }).toList();
    }

    @Transactional
    public BlockedUserResponse block(Long userId) {
        User me = currentUser.require();
        if (userId == null) throw new IllegalArgumentException("차단할 사용자를 골라 주세요.");
        if (userId.equals(me.getId())) throw new IllegalArgumentException("나 자신은 차단할 수 없어요.");
        User target = userRepository.findById(userId)
                .orElseThrow(() -> new EntityNotFoundException("사용자를 찾을 수 없어요."));
        if ("ADMIN".equalsIgnoreCase(target.getRole())) throw new IllegalArgumentException("운영진은 차단할 수 없어요.");
        UserBlock b = blockRepository.findByBlockerIdAndBlockedId(me.getId(), userId).orElseGet(() -> {
            UserBlock n = new UserBlock();
            n.setBlockerId(me.getId());
            n.setBlockedId(userId);
            return blockRepository.save(n);
        });
        return new BlockedUserResponse(userId, target.getNickname(), target.getProfileImageUrl(), b.getCreatedAt());
    }

    @Transactional
    public void unblock(Long userId) {
        User me = currentUser.require();
        blockRepository.findByBlockerIdAndBlockedId(me.getId(), userId).ifPresent(blockRepository::delete);
    }

    @Transactional(readOnly = true)
    public boolean hasBlocked(Long blockerId, Long blockedId) {
        if (blockerId == null || blockedId == null) return false;
        return blockRepository.existsByBlockerIdAndBlockedId(blockerId, blockedId);
    }

    /** 새 메시지를 보낼 수 있는지: 내가 차단했거나 상대가 나를 차단했으면 막는다 */
    public void assertCanContact(User me, User other) {
        if (me == null || other == null || me.getId().equals(other.getId())) return;
        if (hasBlocked(me.getId(), other.getId())) {
            throw new IllegalArgumentException("차단한 사용자예요. 차단을 풀면 메시지를 보낼 수 있어요.");
        }
        if (hasBlocked(other.getId(), me.getId())) {
            throw new IllegalArgumentException("메시지를 보낼 수 없는 상대예요.");
        }
    }
}
