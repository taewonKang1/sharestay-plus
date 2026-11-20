package com.example.sharestay.moderation;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface UserHiddenRoomRepository extends JpaRepository<UserHiddenRoom, Long> {

    @Query("select h.roomId from UserHiddenRoom h where h.userId = :userId")
    List<Long> findRoomIdsByUserId(@Param("userId") Long userId);

    List<UserHiddenRoom> findAllByUserIdOrderByCreatedAtDesc(Long userId);

    Optional<UserHiddenRoom> findByUserIdAndRoomId(Long userId, Long roomId);

    @Modifying
    @Query("delete from UserHiddenRoom h where h.roomId = :roomId")
    void deleteAllByRoomId(@Param("roomId") Long roomId);
}
