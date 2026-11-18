package com.example.sharestay.savedsearch;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface SavedSearchRepository extends JpaRepository<SavedSearch, Long> {
    List<SavedSearch> findByUserIdOrderByIdDesc(Long userId);

    long countByUserId(Long userId);
}
