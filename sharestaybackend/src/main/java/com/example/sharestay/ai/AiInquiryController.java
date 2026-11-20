package com.example.sharestay.ai;

import com.example.sharestay.adminsettings.RoleChangePinService;
import com.example.sharestay.service.CurrentUserService;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

/** 관리자: 고객 문의 AI 답변 (초안·자동 답변 설정) */
@RestController
@RequiredArgsConstructor
@RequestMapping("/api/admin/ai/inquiries")
@PreAuthorize("hasRole('ADMIN')")
public class AiInquiryController {

    private final AiInquiryAnswerService service;
    private final AiSettings settings;
    private final RoleChangePinService pinService;
    private final CurrentUserService currentUser;

    @GetMapping("/auto")
    public Map<String, Object> auto() {
        return Map.of("mode", settings.autoAnswer());
    }

    public record AutoRequest(String mode) {}

    /** 자동 답변 설정 바꾸기 (관리자 비밀번호 필요) */
    @PutMapping("/auto")
    public Map<String, Object> setAuto(@RequestBody AutoRequest req,
                                       @RequestHeader(value = "X-Admin-Unlock", required = false) String unlock) {
        pinService.requireUnlock(unlock);
        settings.setAutoAnswer(req == null ? null : req.mode(), currentUser.require().getUsername());
        return Map.of("mode", settings.autoAnswer());
    }

    @GetMapping("/drafts")
    public List<Map<String, Object>> drafts() {
        return service.drafts();
    }

    @PostMapping("/{id}/draft")
    public Map<String, Object> draft(@PathVariable Long id) {
        return Map.of("id", id, "draft", service.generate(id));
    }

    @PostMapping("/draft-open")
    public Map<String, Object> draftOpen() {
        return Map.of("started", service.draftAllOpen());
    }
}
