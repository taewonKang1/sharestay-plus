package com.example.sharestay.repository;

import com.example.sharestay.entity.User;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface UserRepository extends JpaRepository<User, Long> {
    long countByRoleIgnoreCase(String role);

    Optional<User> findByUsername(String username);
    boolean existsByUsername(String username);

    java.util.List<User> findTop200ByMemberCodeIsNull();
}
