package com.example.sharestay.repository;

import com.example.sharestay.entity.RoomReview;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;

public interface RoomReviewRepository extends JpaRepository<RoomReview, Long> {

    List<RoomReview> findAllByRoomIdOrderByCreatedAtDesc(Long roomId);

    boolean existsByRoomIdAndAuthorId(Long roomId, Long authorId);

    @Query("select r from RoomReview r where r.room.host.user.id = :hostUserId")
    List<RoomReview> findAllByHostUserId(@Param("hostUserId") Long hostUserId);

    @Modifying
    @Query("delete from RoomReview r where r.room.id = :roomId")
    void deleteAllByRoomId(@Param("roomId") Long roomId);
}
