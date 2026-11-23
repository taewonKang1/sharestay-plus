package com.example.sharestay.controller;

import com.example.sharestay.dto.CommunityDtos.*;
import com.example.sharestay.service.ConversationService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/conversations")
@RequiredArgsConstructor
public class ConversationController {

    private final ConversationService service;

    @PostMapping
    public ResponseEntity<ConversationResponse> start(@RequestBody ConversationCreateRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(service.start(request));
    }

    @GetMapping
    public List<ConversationResponse> list() {
        return service.list();
    }

    @GetMapping("/unread-count")
    public UnreadCountResponse unread() {
        return service.unread();
    }

    @GetMapping("/{id}")
    public ConversationResponse get(@PathVariable Long id) {
        return service.get(id);
    }

    @GetMapping("/{id}/messages")
    public List<MessageResponse> messages(@PathVariable Long id) {
        return service.messages(id);
    }

    /** 내가 보낸 메시지 전송 취소 */
    @DeleteMapping("/{id}/messages/{messageId}")
    public MessageResponse cancel(@PathVariable Long id, @PathVariable Long messageId) {
        return service.cancel(id, messageId);
    }

    @PostMapping("/{id}/messages")
    public ResponseEntity<MessageResponse> send(@PathVariable Long id, @RequestBody MessageCreateRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(service.send(id, request));
    }
}
