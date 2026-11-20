package com.example.sharestay.ai;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface AiUsageRepository extends JpaRepository<AiUsage, Long> {
    Optional<AiUsage> findByDayAndFeatureAndModel(String day, String feature, String model);
    List<AiUsage> findByDay(String day);
    List<AiUsage> findByDayGreaterThanEqualOrderByDayAsc(String day);
}
