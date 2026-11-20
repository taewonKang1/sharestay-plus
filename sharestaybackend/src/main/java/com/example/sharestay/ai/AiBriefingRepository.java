package com.example.sharestay.ai;

import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface AiBriefingRepository extends JpaRepository<AiBriefingRecord, Long> {
    Optional<AiBriefingRecord> findFirstByOrderByIdDesc();
}
