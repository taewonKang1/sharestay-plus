package com.example.sharestay.movein;

import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

/** 입주 준비 (수락된 신청의 호스트·지원자만) */
@RestController
@RequiredArgsConstructor
@RequestMapping("/api/move-in/{applicationId}")
public class MoveInController {

    private final MoveInService service;

    public record CheckRequest(String key, Boolean done) {}
    public record DateRequest(String date) {}
    public record AgreementRequest(String text) {}
    public record AgreeRequest(Boolean agree) {}

    @GetMapping
    public Map<String, Object> get(@PathVariable Long applicationId) {
        return service.get(applicationId);
    }

    @PutMapping("/checklist")
    public Map<String, Object> check(@PathVariable Long applicationId, @RequestBody CheckRequest req) {
        return service.check(applicationId, req == null ? null : req.key(), req != null && Boolean.TRUE.equals(req.done()));
    }

    @PutMapping("/date")
    public Map<String, Object> date(@PathVariable Long applicationId, @RequestBody DateRequest req) {
        return service.setDate(applicationId, req == null ? null : req.date());
    }

    @PutMapping("/agreement")
    public Map<String, Object> agreement(@PathVariable Long applicationId, @RequestBody AgreementRequest req) {
        return service.setAgreement(applicationId, req == null ? null : req.text());
    }

    @PostMapping("/agree")
    public Map<String, Object> agree(@PathVariable Long applicationId, @RequestBody(required = false) AgreeRequest req) {
        return service.agree(applicationId, req == null || req.agree() == null || req.agree());
    }

    @PutMapping("/bills")
    public Map<String, Object> bills(@PathVariable Long applicationId, @RequestBody MoveInService.BillsRequest req) {
        return service.setBills(applicationId, req);
    }
}
