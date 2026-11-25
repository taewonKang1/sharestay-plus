package com.example.sharestay.push;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.transaction.annotation.Transactional;

public interface PushSubscriptionRepository extends JpaRepository<PushSubscription, Long> {
    List<PushSubscription> findByUserId(Long userId);

    Optional<PushSubscription> findByEndpoint(String endpoint);

    long countByUserId(Long userId);

    @Transactional
    void deleteByEndpoint(String endpoint);

    @Transactional
    void deleteByUserId(Long userId);

    @Transactional
    void deleteByEndpointAndUserId(String endpoint, Long userId);
}
