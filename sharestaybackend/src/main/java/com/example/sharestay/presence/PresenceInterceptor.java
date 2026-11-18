package com.example.sharestay.presence;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;

/** 로그인한 사용자의 요청마다 마지막 활동 시각을 남긴다 */
@Component
@RequiredArgsConstructor
public class PresenceInterceptor implements HandlerInterceptor {

    private final PresenceService presenceService;
    private final com.example.sharestay.loginlog.LoginRecordService loginRecordService;

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.isAuthenticated() && !(auth instanceof AnonymousAuthenticationToken)) {
            presenceService.touch(auth.getName());
            // 접속 이력: 화면 ping이 오지 않아도(짧은 방문, 앱 백그라운드 등) API 요청만으로 IP·기기를 남긴다.
            // ping은 기기 상세값까지 따로 남기므로 여기서는 건너뛴다.
            if (!request.getRequestURI().startsWith("/api/users/me/ping")) {
                loginRecordService.recordAccessForUsername(request, auth.getName());
            }
        }
        return true;
    }
}
