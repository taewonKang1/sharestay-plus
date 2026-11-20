package com.example.sharestay.moderation;

import com.example.sharestay.entity.Room;
import com.example.sharestay.entity.User;
import com.example.sharestay.repository.RoomRepository;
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

/** 회원 본인의 '이 방 숨기기' */
@Service
@RequiredArgsConstructor
public class HiddenRoomService {

    private final UserHiddenRoomRepository repository;
    private final RoomRepository roomRepository;
    private final CurrentUserService currentUser;

    public record HiddenRoomResponse(Long roomId, String code, String title, String address, LocalDateTime createdAt) {}

    @Transactional(readOnly = true)
    public List<HiddenRoomResponse> list() {
        User me = currentUser.require();
        List<UserHiddenRoom> rows = repository.findAllByUserIdOrderByCreatedAtDesc(me.getId());
        Map<Long, Room> rooms = roomRepository.findAllById(rows.stream().map(UserHiddenRoom::getRoomId).toList())
                .stream().collect(Collectors.toMap(Room::getId, Function.identity()));
        return rows.stream().filter(h -> rooms.containsKey(h.getRoomId())).map(h -> {
            Room r = rooms.get(h.getRoomId());
            return new HiddenRoomResponse(r.getId(), r.getCode(), r.getTitle(), r.getAddress(), h.getCreatedAt());
        }).toList();
    }

    @Transactional
    public void hide(Long roomId) {
        User me = currentUser.require();
        if (roomId == null || !roomRepository.existsById(roomId)) throw new EntityNotFoundException("방을 찾을 수 없어요.");
        if (repository.findByUserIdAndRoomId(me.getId(), roomId).isPresent()) return;
        UserHiddenRoom h = new UserHiddenRoom();
        h.setUserId(me.getId());
        h.setRoomId(roomId);
        repository.save(h);
    }

    @Transactional
    public void unhide(Long roomId) {
        User me = currentUser.require();
        repository.findByUserIdAndRoomId(me.getId(), roomId).ifPresent(repository::delete);
    }
}
