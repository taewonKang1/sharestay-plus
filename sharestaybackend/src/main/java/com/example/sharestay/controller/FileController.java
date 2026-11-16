package com.example.sharestay.controller;

import com.example.sharestay.repository.StoredFileRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

import java.util.concurrent.TimeUnit;

@RestController
@RequiredArgsConstructor
public class FileController {

    private final StoredFileRepository storedFileRepository;

    @GetMapping("/api/files/{id}")
    @Transactional(readOnly = true)
    public ResponseEntity<byte[]> get(@PathVariable String id) {
        return storedFileRepository.findById(id)
                .map(f -> ResponseEntity.ok()
                        .contentType(MediaType.parseMediaType(f.getContentType()))
                        .cacheControl(CacheControl.maxAge(365, TimeUnit.DAYS).cachePublic().immutable())
                        .header("X-Content-Type-Options", "nosniff")
                        .body(f.getData()))
                .orElse(ResponseEntity.notFound().build());
    }
}
