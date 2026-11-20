package com.example.sharestay.moderation;

import com.example.sharestay.entity.User;
import com.example.sharestay.repository.RoomRepository;
import com.example.sharestay.service.CurrentUserService;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.function.Function;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 로그인한 회원 본인에게만 적용되는 목록 거르기: 숨긴 방, 차단한 사용자의 방·글.
 * 공용 캐시를 거친 목록에 마지막으로 적용한다 (비로그인 방문자는 영향 없음).
 */
@Service
@RequiredArgsConstructor
public class PersonalFilterService {

    private final CurrentUserService currentUser;
    private final UserHiddenRoomRepository hiddenRoomRepository;
    private final UserBlockRepository blockRepository;
    private final RoomRepository roomRepository;

    public record Filter(Set<Long> hiddenRoomIds, Set<Long> blockedUserIds) {
        static final Filter NONE = new Filter(Set.of(), Set.of());

        public boolean isEmpty() {
            return hiddenRoomIds.isEmpty() && blockedUserIds.isEmpty();
        }

        public boolean hidesRoom(Long roomId, Long hostUserId) {
            return (roomId != null && hiddenRoomIds.contains(roomId))
                    || (hostUserId != null && blockedUserIds.contains(hostUserId));
        }

        public boolean hidesAuthor(Long userId) {
            return userId != null && blockedUserIds.contains(userId);
        }
    }

    @Transactional(readOnly = true)
    public Filter current() {
        User me = currentUser.find().orElse(null);
        if (me == null) return Filter.NONE;
        return new Filter(Set.copyOf(hiddenRoomRepository.findRoomIdsByUserId(me.getId())),
                Set.copyOf(blockRepository.findBlockedIds(me.getId())));
    }

    /** 방 번호만 아는 목록(지도 등)용: 숨긴 방 + 차단한 사용자가 올린 방 */
    @Transactional(readOnly = true)
    public Set<Long> excludedRoomIds() {
        Filter f = current();
        if (f.isEmpty()) return Set.of();
        Set<Long> out = new HashSet<>(f.hiddenRoomIds());
        if (!f.blockedUserIds().isEmpty()) out.addAll(roomRepository.findIdsByHostUserIds(f.blockedUserIds()));
        return out;
    }

    /** 방 목록 거르기 */
    public <T> List<T> filterRooms(List<T> rooms, Function<T, Long> roomId, Function<T, Long> hostUserId) {
        Filter f = current();
        if (f.isEmpty() || rooms == null) return rooms;
        return rooms.stream().filter(r -> !f.hidesRoom(roomId.apply(r), hostUserId.apply(r))).toList();
    }
}
