package com.example.sharestay.controller;

import com.example.sharestay.dto.CommunityDtos.*;
import com.example.sharestay.service.RoomReviewService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/reviews")
@RequiredArgsConstructor
public class RoomReviewController {

    private final RoomReviewService service;

    @GetMapping("/room/{roomId}")
    public RoomReviewsResponse forRoom(@PathVariable Long roomId) {
        return service.forRoom(roomId);
    }

    @GetMapping("/room/{roomId}/eligibility")
    public ReviewEligibilityResponse eligibility(@PathVariable Long roomId) {
        return service.eligibility(roomId);
    }

    @PostMapping
    public ResponseEntity<ReviewResponse> create(@RequestBody ReviewCreateRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(service.create(request));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@PathVariable Long id) {
        service.delete(id);
        return ResponseEntity.noContent().build();
    }
}
