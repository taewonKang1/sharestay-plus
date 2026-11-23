package com.example.sharestay.repository;

import com.example.sharestay.entity.Ban;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface BanRepository extends JpaRepository<Ban, Long> {
    List<Ban> findByUserId(Long userId);
    // 특정 사용자의 모든 정지 기록 조회
    List<Ban> findByIsActiveTrue();

    List<Ban> findByIsActiveTrueAndUserUsernameIgnoreCase(String username);

    List<Ban> findByIsActiveTrueAndEndDateBefore(java.time.LocalDateTime now);

    /** 아직 활성일 때만 해제한다. 동시에 두 곳에서 해제해도 한 번만 성공(1 반환)한다 */
    @org.springframework.data.jpa.repository.Modifying(clearAutomatically = false, flushAutomatically = true)
    @org.springframework.data.jpa.repository.Query("update Ban b set b.isActive = false where b.id = :id and b.isActive = true")
    int deactivateIfActive(@org.springframework.data.repository.query.Param("id") Long id);
    // 모든 활성 상태의 정지 기록 조회
    Optional<Ban> findFirstByUserIdAndIsActiveTrueOrderByIdDesc(Long userId);
    // 특정 사용자의 활성 상태 정지 기록 조회
}
