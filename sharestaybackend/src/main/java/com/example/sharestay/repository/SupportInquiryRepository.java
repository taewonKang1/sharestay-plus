package com.example.sharestay.repository;

import com.example.sharestay.entity.SupportInquiry;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface SupportInquiryRepository extends JpaRepository<SupportInquiry, Long> {

    List<SupportInquiry> findAllByUserIdOrderByCreatedAtDesc(Long userId);

    List<SupportInquiry> findAllByOrderByCreatedAtDesc();

    List<SupportInquiry> findAllByStatusOrderByCreatedAtDesc(String status);
}
