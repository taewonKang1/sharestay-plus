package com.example.sharestay.movein;

import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface MoveInPlanRepository extends JpaRepository<MoveInPlan, Long> {
    Optional<MoveInPlan> findByApplicationId(Long applicationId);
}
