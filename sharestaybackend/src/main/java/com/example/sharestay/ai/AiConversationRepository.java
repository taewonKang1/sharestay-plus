package com.example.sharestay.ai;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface AiConversationRepository extends JpaRepository<AiConversation, Long> {
    List<AiConversation> findTop50ByUserIdAndDeletedAtIsNullOrderByUpdatedAtDesc(Long userId);
}
