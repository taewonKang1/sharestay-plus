package com.example.sharestay.controller;

import com.example.sharestay.dto.CommunityDtos.*;
import com.example.sharestay.service.RoommateApplicationService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/applications")
@RequiredArgsConstructor
public class RoommateApplicationController {

    private final RoommateApplicationService service;

    @PostMapping
    public ResponseEntity<ApplicationResponse> apply(@RequestBody ApplicationCreateRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(service.apply(request));
    }

    @GetMapping("/my")
    public List<ApplicationResponse> mine() {
        return service.mine();
    }

    @GetMapping("/received")
    public List<ApplicationResponse> received() {
        return service.received();
    }

    @GetMapping("/room/{roomId}/mine")
    public ResponseEntity<ApplicationResponse> mineForRoom(@PathVariable Long roomId) {
        return service.mineForRoom(roomId).map(ResponseEntity::ok)
                .orElseGet(() -> ResponseEntity.noContent().build());
    }

    @PatchMapping("/{id}")
    public ApplicationResponse changeStatus(@PathVariable Long id, @RequestBody ApplicationStatusRequest request) {
        return service.changeStatus(id, request);
    }
}
