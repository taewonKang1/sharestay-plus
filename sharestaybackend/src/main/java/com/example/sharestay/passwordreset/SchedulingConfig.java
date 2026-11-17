package com.example.sharestay.passwordreset;

import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;

/** 오래된 재설정 토큰 정리 등 예약 작업 */
@Configuration
@EnableScheduling
public class SchedulingConfig {
}
