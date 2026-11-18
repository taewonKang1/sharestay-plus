package com.example.sharestay.loginlog;

import java.time.LocalDateTime;
import java.util.List;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

public interface LoginRecordRepository extends JpaRepository<LoginRecord, Long> {
    List<LoginRecord> findByUserIdOrderByCreatedAtDesc(Long userId, Pageable pageable);

    List<LoginRecord> findAllByOrderByCreatedAtDesc(Pageable pageable);

    /** 회원별 마지막 로그인 성공 기록 */
    @Query("select r from LoginRecord r where r.success = true and r.userId is not null and r.createdAt = "
            + "(select max(r2.createdAt) from LoginRecord r2 where r2.userId = r.userId and r2.success = true)")
    List<LoginRecord> findLastSuccessPerUser();

    @Query("select count(distinct r.ip) from LoginRecord r where r.userId = :userId and r.success = true")
    long countDistinctIps(Long userId);

    @Modifying
    @Query("delete from LoginRecord r where r.createdAt < :before")
    int deleteOlderThan(LocalDateTime before);

    @Modifying
    @Query("delete from LoginRecord r where r.userId = :userId")
    int deleteByUserId(Long userId);
}
