package com.example.sharestay.roommate;

import com.example.sharestay.dto.CommunityDtos.ConversationResponse;
import com.example.sharestay.roommate.RoommatePostService.PostRequest;
import com.example.sharestay.roommate.RoommatePostService.PostResponse;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

/** 룸메이트 구해요 게시판 */
@RestController
@RequiredArgsConstructor
@RequestMapping("/api/roommate-posts")
public class RoommatePostController {

    private final RoommatePostService service;

    public record StatusRequest(String status) {}
    public record ContactRequest(String message) {}

    @GetMapping
    public List<PostResponse> list() {
        return service.listOpen();
    }

    @GetMapping("/mine")
    public List<PostResponse> mine() {
        return service.mine();
    }

    @GetMapping("/{key}")
    public PostResponse get(@PathVariable String key) {
        return service.get(key);
    }

    @PostMapping
    public PostResponse create(@RequestBody PostRequest req) {
        return service.create(req);
    }

    @PutMapping("/{key}")
    public PostResponse update(@PathVariable String key, @RequestBody PostRequest req) {
        return service.update(key, req);
    }

    @PatchMapping("/{key}/status")
    public PostResponse status(@PathVariable String key, @RequestBody StatusRequest req) {
        return service.setStatus(key, req == null ? null : req.status());
    }

    @PostMapping("/{key}/contact")
    public ConversationResponse contact(@PathVariable String key, @RequestBody(required = false) ContactRequest req) {
        return service.contact(key, req == null ? null : req.message());
    }
}
