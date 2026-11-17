package com.example.sharestay.demo;

import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

/** 관리자 전용: 시연용 활동 데이터 생성·삭제 */
@RestController
@RequiredArgsConstructor
@RequestMapping("/api/admin/demo-activity")
@PreAuthorize("hasRole('ADMIN')")
public class DemoActivityController {

    private final DemoActivityService service;

    @PostMapping
    public DemoActivityService.Result generate(
            @RequestParam(defaultValue = "60") int rooms,
            @RequestParam(required = false) List<Long> roomIds) {
        return service.generate(rooms, roomIds);
    }

    @DeleteMapping
    public Map<String, Integer> clear() {
        return service.clear();
    }
}
