package com.example.sharestay.savedsearch;

import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

@RestController
@RequiredArgsConstructor
@RequestMapping("/api/saved-searches")
public class SavedSearchController {

    private final SavedSearchService service;

    @GetMapping
    public List<Map<String, Object>> list() {
        return service.list();
    }

    @GetMapping("/summary")
    public Map<String, Object> summary() {
        return service.summary();
    }

    @PostMapping
    public Map<String, Object> create(@RequestBody SavedSearchService.SaveRequest body) {
        return service.create(body);
    }

    @PostMapping("/{id}/seen")
    public Map<String, Object> seen(@PathVariable Long id) {
        return service.markSeen(id);
    }

    @DeleteMapping("/{id}")
    public void delete(@PathVariable Long id) {
        service.delete(id);
    }
}
