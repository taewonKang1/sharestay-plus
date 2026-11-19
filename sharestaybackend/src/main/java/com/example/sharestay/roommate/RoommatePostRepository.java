package com.example.sharestay.roommate;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface RoommatePostRepository extends JpaRepository<RoommatePost, Long> {

    @Query("select p from RoommatePost p join fetch p.author where p.status = 'OPEN' order by p.updatedAt desc")
    List<RoommatePost> findOpen();

    @Query("select p from RoommatePost p join fetch p.author where p.author.id = :userId and p.status <> 'DELETED' order by p.updatedAt desc")
    List<RoommatePost> findMine(Long userId);

    Optional<RoommatePost> findByCode(String code);

    long countByAuthorIdAndStatus(Long authorId, String status);

    List<RoommatePost> findByAuthorId(Long authorId);
}
