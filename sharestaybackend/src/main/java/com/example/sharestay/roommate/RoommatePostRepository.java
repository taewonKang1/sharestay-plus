package com.example.sharestay.roommate;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface RoommatePostRepository extends JpaRepository<RoommatePost, Long> {

    @Query("select p from RoommatePost p join fetch p.author where p.status = 'OPEN' and (p.hidden is null or p.hidden = false) order by p.updatedAt desc")
    List<RoommatePost> findOpen();

    /** 관리자 콘텐츠 관리 목록 (지운 글 제외) */
    @Query(value = """
      select p from RoommatePost p join fetch p.author a
      where p.status <> 'DELETED' and (:hiddenOnly = false or p.hidden = true)
        and (:q is null or p.title like concat('%', :q, '%') or p.code = :q or a.nickname like concat('%', :q, '%'))
    """, countQuery = """
      select count(p) from RoommatePost p join p.author a
      where p.status <> 'DELETED' and (:hiddenOnly = false or p.hidden = true)
        and (:q is null or p.title like concat('%', :q, '%') or p.code = :q or a.nickname like concat('%', :q, '%'))
    """)
    org.springframework.data.domain.Page<RoommatePost> searchForAdmin(@org.springframework.data.repository.query.Param("q") String q,
            @org.springframework.data.repository.query.Param("hiddenOnly") boolean hiddenOnly,
            org.springframework.data.domain.Pageable pageable);

    @Query("select p from RoommatePost p join fetch p.author where p.author.id = :userId and p.status <> 'DELETED' order by p.updatedAt desc")
    List<RoommatePost> findMine(Long userId);

    Optional<RoommatePost> findByCode(String code);

    long countByAuthorIdAndStatus(Long authorId, String status);

    List<RoommatePost> findByAuthorId(Long authorId);
}
