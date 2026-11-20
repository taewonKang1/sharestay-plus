package com.example.sharestay.ai;

import java.util.Collection;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

public interface AiChatMessageRepository extends JpaRepository<AiChatMessage, Long> {
    List<AiChatMessage> findByConversationIdOrderByIdAsc(Long conversationId);

    List<AiChatMessage> findByStatus(String status);

    boolean existsByConversationIdAndStatus(Long conversationId, String status);

    @Modifying
    @Query("delete from AiChatMessage m where m.conversationId = ?1")
    void deleteByConversationId(Long conversationId);

    @Query("select m.conversationId from AiChatMessage m where m.status = 'PENDING' and m.conversationId in ?1")
    List<Long> pendingIn(Collection<Long> conversationIds);
}
