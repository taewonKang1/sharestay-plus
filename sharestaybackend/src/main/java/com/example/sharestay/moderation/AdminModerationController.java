package com.example.sharestay.moderation;

import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

/**
 * 운영진 콘텐츠 관리. type = room | roommate-post | review, id = 숫자 번호 또는 코드(방 R…, 글 P…)
 */
@RestController
@RequiredArgsConstructor
@RequestMapping("/api/admin/moderation")
@PreAuthorize("hasRole('ADMIN')")
public class AdminModerationController {

    private final AdminModerationService service;

    public record HiddenRequest(Boolean hidden, String reason) {}

    @GetMapping("/{type}")
    public Map<String, Object> list(@PathVariable String type,
                                    @RequestParam(required = false) String q,
                                    @RequestParam(defaultValue = "false") boolean hiddenOnly,
                                    @RequestParam(defaultValue = "0") int page,
                                    @RequestParam(defaultValue = "20") int size) {
        return service.list(type, q, hiddenOnly, page, size);
    }

    @PatchMapping("/{type}/{id}/hidden")
    public Map<String, Object> setHidden(@PathVariable String type, @PathVariable String id, @RequestBody HiddenRequest body) {
        boolean hide = body != null && Boolean.TRUE.equals(body.hidden());
        return service.setHidden(type, id, hide, body == null ? null : body.reason());
    }

    @DeleteMapping("/{type}/{id}")
    public ResponseEntity<Void> delete(@PathVariable String type, @PathVariable String id) {
        service.delete(type, id);
        return ResponseEntity.noContent().build();
    }
}
