package com.example.sharestay.ai;

import java.util.Collection;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

public interface AiFileRepository extends JpaRepository<AiFile, Long> {
    /** 파일 내용 없이 정보만 */
    record FileInfo(Long id, Long userId, Long conversationId, String name, String mediaType, long size, String kind) {}

    @Query("select new com.example.sharestay.ai.AiFileRepository$FileInfo(f.id, f.userId, f.conversationId, f.name, f.mediaType, f.size, f.kind) from AiFile f where f.id in ?1")
    List<FileInfo> infos(Collection<Long> ids);

    @Modifying
    @Query("delete from AiFile f where f.conversationId = ?1")
    void deleteByConversationId(Long conversationId);
}
