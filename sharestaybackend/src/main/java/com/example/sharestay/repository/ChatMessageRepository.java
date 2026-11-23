package com.example.sharestay.repository;

import com.example.sharestay.entity.ChatMessage;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDateTime;
import java.util.List;

public interface ChatMessageRepository extends JpaRepository<ChatMessage, Long> {

    List<ChatMessage> findAllByConversationIdOrderByCreatedAtAsc(Long conversationId);

    List<ChatMessage> findAllByConversationIdInOrderByCreatedAtAsc(List<Long> conversationIds);

    @Query("select count(m) from ChatMessage m where m.conversation.id = :conversationId " +
            "and m.sender.id <> :userId and m.readAt is null and m.canceledAt is null")
    long countUnread(@Param("conversationId") Long conversationId, @Param("userId") Long userId);

    @Query("select count(m) from ChatMessage m where (m.conversation.guest.id = :userId or m.conversation.hostUser.id = :userId) " +
            "and m.sender.id <> :userId and m.readAt is null and m.canceledAt is null")
    long countAllUnread(@Param("userId") Long userId);

    @Modifying
    @Query("update ChatMessage m set m.readAt = :now where m.conversation.id = :conversationId " +
            "and m.sender.id <> :userId and m.readAt is null")
    int markRead(@Param("conversationId") Long conversationId, @Param("userId") Long userId, @Param("now") LocalDateTime now);

    java.util.Optional<ChatMessage> findFirstByConversationIdAndCanceledAtIsNullOrderByCreatedAtDescIdDesc(Long conversationId);

    @Modifying
    @Query("delete from ChatMessage m where m.conversation.id in " +
            "(select c.id from Conversation c where c.room.id = :roomId)")
    void deleteAllByRoomId(@Param("roomId") Long roomId);
}
