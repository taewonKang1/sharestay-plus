package com.example.sharestay.loginlog;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

public interface AccessRecordRepository extends JpaRepository<AccessRecord, Long> {
    Optional<AccessRecord> findFirstByUserIdAndIpAndDeviceNameAndBrowser(Long userId, String ip, String deviceName, String browser);

    List<AccessRecord> findByUserIdOrderByLastSeenAtDesc(Long userId, Pageable pageable);

    @Query("select count(distinct a.ip) from AccessRecord a where a.userId = :userId")
    long countDistinctIps(Long userId);

    @Modifying
    @Query("delete from AccessRecord a where a.lastSeenAt < :before")
    int deleteOlderThan(LocalDateTime before);

    @Modifying
    @Query("delete from AccessRecord a where a.userId = :userId")
    int deleteByUserId(Long userId);
}
