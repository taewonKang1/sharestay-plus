package com.example.sharestay.repository;

import com.example.sharestay.entity.Conversation;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface ConversationRepository extends JpaRepository<Conversation, Long> {

    Optional<Conversation> findByRoomIdAndGuestId(Long roomId, Long guestId);

    @Query("select c from Conversation c where c.guest.id = :userId or c.hostUser.id = :userId " +
            "order by coalesce(c.lastMessageAt, c.createdAt) desc")
    List<Conversation> findAllForUser(@Param("userId") Long userId);

    List<Conversation> findAllByHostUserId(Long hostUserId);

    /** 이 회원과의 운영진 1:1 대화 (있으면 다시 쓴다) */
    Optional<Conversation> findFirstByGuestIdAndSupportTrueOrderByIdAsc(Long guestId);

    Optional<Conversation> findFirstByPostIdAndGuestId(Long postId, Long guestId);

    @Modifying
    @Query("delete from Conversation c where c.room.id = :roomId")
    void deleteAllByRoomId(@Param("roomId") Long roomId);
}
