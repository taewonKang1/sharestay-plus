package com.example.sharestay.exception;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

import java.util.Map;
// 모든 예외를 통일된 방식으로 처리
@RestControllerAdvice
public class GlobalExceptionHandler {

    @ExceptionHandler(BannedUserException.class)
    public ResponseEntity<Map<String, String>> handleBannedUser(BannedUserException ex) {
        return ResponseEntity.status(HttpStatus.FORBIDDEN)
                .body(Map.of(
                        "error", "banned_user",
                        "message", ex.getMessage()
                ));
    }

    @ExceptionHandler(org.springframework.security.access.AccessDeniedException.class)
    public ResponseEntity<Map<String, String>> handleAccessDenied(Exception ex) {
        return error(HttpStatus.FORBIDDEN, "forbidden", "권한이 없습니다.");
    }

    @ExceptionHandler(org.springframework.security.core.AuthenticationException.class)
    public ResponseEntity<Map<String, String>> handleAuth(Exception ex) {
        return error(HttpStatus.UNAUTHORIZED, "unauthorized", "인증이 필요합니다.");
    }

    @ExceptionHandler({jakarta.persistence.EntityNotFoundException.class,
            java.util.NoSuchElementException.class})
    public ResponseEntity<Map<String, String>> handleNotFound(Exception ex) {
        return error(HttpStatus.NOT_FOUND, "not_found", safe(ex.getMessage(), "대상을 찾을 수 없습니다."));
    }

    @ExceptionHandler({IllegalArgumentException.class, IllegalStateException.class,
            org.springframework.web.bind.MethodArgumentNotValidException.class,
            org.springframework.web.method.annotation.MethodArgumentTypeMismatchException.class,
            org.springframework.http.converter.HttpMessageNotReadableException.class,
            org.springframework.web.bind.MissingServletRequestParameterException.class})
    public ResponseEntity<Map<String, String>> handleBadRequest(Exception ex) {
        if (ex instanceof org.springframework.validation.BindException be) return handleBind(be);
        String msg = (ex instanceof IllegalArgumentException || ex instanceof IllegalStateException)
                ? safe(ex.getMessage(), "잘못된 요청입니다.") : "잘못된 요청입니다.";
        return error(HttpStatus.BAD_REQUEST, "bad_request", msg);
    }

    private static final Map<String, String> FIELD_LABELS = Map.ofEntries(
            Map.entry("rentPrice", "월세"), Map.entry("deposit", "보증금"), Map.entry("latitude", "위도"),
            Map.entry("longitude", "경도"), Map.entry("totalMembers", "총 인원"), Map.entry("availabilityStatus", "모집 상태"),
            Map.entry("hostId", "호스트 정보"));

    /** 폼 값(@ModelAttribute)을 숫자 등으로 못 바꿨을 때: 어떤 항목인지 알려 준다 */
    @ExceptionHandler(org.springframework.validation.BindException.class)
    public ResponseEntity<Map<String, String>> handleBind(org.springframework.validation.BindException ex) {
        var fe = ex.getFieldError();
        String field = fe == null ? null : FIELD_LABELS.getOrDefault(fe.getField(), fe.getField());
        String msg = field == null ? "입력값을 확인해 주세요." : field + " 값을 확인해 주세요. 숫자만 입력할 수 있습니다.";
        return error(HttpStatus.BAD_REQUEST, "bad_request", msg);
    }

    @ExceptionHandler(org.springframework.web.multipart.MaxUploadSizeExceededException.class)
    public ResponseEntity<Map<String, String>> handleTooLarge(Exception ex) {
        return error(HttpStatus.PAYLOAD_TOO_LARGE, "too_large", "파일 크기가 너무 큽니다.");
    }

    @ExceptionHandler(org.springframework.web.servlet.resource.NoResourceFoundException.class)
    public ResponseEntity<Map<String, String>> handleNoResource(Exception ex) {
        return error(HttpStatus.NOT_FOUND, "not_found", "요청한 경로가 없습니다.");
    }

    @ExceptionHandler(RuntimeException.class)
    public ResponseEntity<Map<String, String>> handleRuntime(RuntimeException ex) {
        // 기존 서비스 코드가 RuntimeException으로 사용자 메시지를 던지는 경우가 많아 400으로 처리
        log.warn("Request failed: {}", ex.toString());
        return error(HttpStatus.BAD_REQUEST, "bad_request", safe(ex.getMessage(), "요청을 처리할 수 없습니다."));
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<Map<String, String>> handleOtherExceptions(Exception ex) {
        log.error("Unhandled exception", ex);
        return error(HttpStatus.INTERNAL_SERVER_ERROR, "server_error", "서버 오류가 발생했습니다.");
    }

    private static final org.slf4j.Logger log =
            org.slf4j.LoggerFactory.getLogger(GlobalExceptionHandler.class);

    private static ResponseEntity<Map<String, String>> error(HttpStatus status, String code, String message) {
        return ResponseEntity.status(status).body(Map.of("error", code, "message", message));
    }

    /** 내부 예외 메시지(SQL, 스택 등)가 그대로 노출되지 않도록 한국어 사용자 메시지만 통과 */
    private static String safe(String message, String fallback) {
        if (message == null || message.isBlank() || message.length() > 200
                || message.contains("Exception") || message.contains("could not") || message.contains("SQL")
                || message.contains("java.") || message.contains("com.") || message.contains("Cannot invoke")
                || message.contains("null")) {
            return fallback;
        }
        return message;
    }
}
