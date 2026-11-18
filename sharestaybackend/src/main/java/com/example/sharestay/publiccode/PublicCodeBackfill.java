package com.example.sharestay.publiccode;

import com.example.sharestay.entity.Room;
import com.example.sharestay.entity.User;
import com.example.sharestay.repository.RoomRepository;
import com.example.sharestay.repository.UserRepository;
import java.util.List;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

/** 코드가 없는 예전 방·회원에 코드를 한 번 채운다. 다 채워지면 조회 한 번으로 끝난다. */
@Component
@RequiredArgsConstructor
@Slf4j
public class PublicCodeBackfill {

    private final RoomRepository roomRepository;
    private final UserRepository userRepository;
    private final TransactionTemplate tx;

    @EventListener(ApplicationReadyEvent.class)
    public void fill() {
        try {
            int rooms = 0, users = 0;
            while (true) {
                Integer n = tx.execute(s -> {
                    List<Room> batch = roomRepository.findTop200ByCodeIsNull();
                    batch.forEach(r -> r.setCode(PublicCode.generate('R')));
                    roomRepository.saveAll(batch);
                    return batch.size();
                });
                if (n == null || n == 0) break;
                rooms += n;
            }
            while (true) {
                Integer n = tx.execute(s -> {
                    List<User> batch = userRepository.findTop200ByMemberCodeIsNull();
                    batch.forEach(u -> u.setMemberCode(PublicCode.generate('M')));
                    userRepository.saveAll(batch);
                    return batch.size();
                });
                if (n == null || n == 0) break;
                users += n;
            }
            if (rooms + users > 0) log.info("공개 코드 채움: 방 {}개, 회원 {}명", rooms, users);
        } catch (Exception e) {
            log.warn("공개 코드 채우기 실패: {}", e.getMessage());
        }
    }
}
