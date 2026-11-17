package com.example.sharestay.controller;

import com.example.sharestay.dto.CommunityDtos.*;
import com.example.sharestay.service.SupportInquiryService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/inquiries")
@RequiredArgsConstructor
public class SupportInquiryController {

    private final SupportInquiryService service;

    /** 비회원도 작성 가능 */
    @PostMapping
    public ResponseEntity<InquiryResponse> create(@RequestBody InquiryCreateRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(service.create(request));
    }

    @GetMapping("/my")
    public List<InquiryResponse> mine() {
        return service.mine();
    }

    /** 관리자 전체 목록 (status=OPEN|ANSWERED 필터) */
    @GetMapping
    public List<InquiryResponse> adminList(@RequestParam(required = false) String status) {
        return service.adminList(status);
    }

    @GetMapping("/{id}")
    public InquiryResponse get(@PathVariable Long id) {
        return service.get(id);
    }

    @PatchMapping("/{id}/answer")
    public InquiryResponse answer(@PathVariable Long id, @RequestBody InquiryAnswerRequest request) {
        return service.answer(id, request);
    }
}
