package com.example.sharestay.ai;

import com.example.sharestay.entity.User;
import com.example.sharestay.service.CurrentUserService;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

/** AI 비서 대화 API (로그인 필요). 운영진은 첨부·도구·스킬을 더 쓸 수 있다 */
@RestController
@RequestMapping("/api/ai/chat")
@RequiredArgsConstructor
public class AiChatController {

    private final AiChatService chat;
    private final CurrentUserService currentUser;

    @GetMapping("/options")
    public Map<String, Object> options() {
        return chat.options(currentUser.require(), currentUser.isAdmin());
    }

    @GetMapping("/conversations")
    public List<Map<String, Object>> list() {
        return chat.list(currentUser.require());
    }

    @GetMapping("/conversations/{id}")
    public Map<String, Object> get(@PathVariable Long id) {
        return chat.get(currentUser.require(), currentUser.isAdmin(), id);
    }

    @DeleteMapping("/conversations/{id}")
    public ResponseEntity<Void> delete(@PathVariable Long id) {
        chat.delete(currentUser.require(), id);
        return ResponseEntity.noContent().build();
    }

    /** 질문 저장 후 바로 돌려준다. 답변은 백그라운드에서 만들어져 저장된다 */
    @PostMapping("/send")
    public Map<String, Object> send(@RequestBody AiChatService.SendRequest req) {
        return chat.send(currentUser.require(), currentUser.isAdmin(), req);
    }

    @PostMapping(value = "/files", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public Map<String, Object> upload(@RequestParam("file") MultipartFile file) throws Exception {
        User me = currentUser.require();
        if (!currentUser.isAdmin()) throw new AccessDeniedException("첨부파일은 운영진만 쓸 수 있어요.");
        return chat.upload(me, file);
    }

    @GetMapping("/files/{id}")
    public ResponseEntity<byte[]> download(@PathVariable Long id) {
        AiFile f = chat.download(currentUser.require(), id);
        String encoded = URLEncoder.encode(f.getName(), StandardCharsets.UTF_8).replace("+", "%20");
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename*=UTF-8''" + encoded)
                .contentType(MediaType.parseMediaType(f.getMediaType()))
                .body(f.getData());
    }
}
