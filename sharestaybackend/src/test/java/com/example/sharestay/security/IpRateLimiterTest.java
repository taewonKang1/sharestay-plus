package com.example.sharestay.security;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.Test;

class IpRateLimiterTest {

    @Test
    void allowsUpToLimitThenBlocks() {
        IpRateLimiter r = new IpRateLimiter(60_000, 3, 100);
        assertTrue(r.tryAcquire("1.1.1.1"));
        assertTrue(r.tryAcquire("1.1.1.1"));
        assertTrue(r.tryAcquire("1.1.1.1"));
        assertFalse(r.tryAcquire("1.1.1.1"));
        assertTrue(r.tryAcquire("2.2.2.2"));
    }

    @Test
    void keyCountStaysBoundedAndExistingBlocksSurvive() {
        IpRateLimiter r = new IpRateLimiter(60_000, 1, 10);
        r.tryAcquire("victim");
        assertFalse(r.tryAcquire("victim"));
        for (int i = 0; i < 1000; i++) r.tryAcquire("k" + i);
        assertTrue(r.size() <= 10);
        assertFalse(r.tryAcquire("victim"), "다른 키를 쏟아부어도 기존 차단이 풀리면 안 된다");
    }
}
