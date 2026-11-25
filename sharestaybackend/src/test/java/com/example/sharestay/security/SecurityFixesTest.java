package com.example.sharestay.security;

import com.example.sharestay.ai.SecurityFixesProbe;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class SecurityFixesTest {

    @Test
    void pushOnlyAcceptsBrowserPushServices() {
        assertTrue(com.example.sharestay.push.PushServiceProbe.ok("https://fcm.googleapis.com/fcm/send/abc"));
        assertTrue(com.example.sharestay.push.PushServiceProbe.ok("https://updates.push.services.mozilla.com/wpush/v2/x"));
        assertTrue(com.example.sharestay.push.PushServiceProbe.ok("https://web.push.apple.com/QOx"));
        assertTrue(com.example.sharestay.push.PushServiceProbe.ok("https://wns2-par02p.notify.windows.com/w/?token=1"));
        assertFalse(com.example.sharestay.push.PushServiceProbe.ok("https://attacker.example/x"));
        assertFalse(com.example.sharestay.push.PushServiceProbe.ok("https://127.0.0.1:8090/api"));
        assertFalse(com.example.sharestay.push.PushServiceProbe.ok("https://192.168.0.1/"));
        assertFalse(com.example.sharestay.push.PushServiceProbe.ok("https://fcm.googleapis.com.attacker.example/"));
        assertFalse(com.example.sharestay.push.PushServiceProbe.ok("https://fcm.googleapis.com:8443/x"));
        assertFalse(com.example.sharestay.push.PushServiceProbe.ok("https://user@fcm.googleapis.com/x"));
        assertFalse(com.example.sharestay.push.PushServiceProbe.ok("http://fcm.googleapis.com/x"));
    }

    @Test
    void aiSendsInquiryAnswerOnlyWhenStaffNamesIt() {
        assertTrue(SecurityFixesProbe.send("12번 문의 답변 보내 줘", 12));
        assertTrue(SecurityFixesProbe.send("문의 12 발송해", 12));
        assertFalse(SecurityFixesProbe.send("답변 대기 문의 처리해 줘", 12));
        assertFalse(SecurityFixesProbe.send("다 보내 줘", 12));
        assertFalse(SecurityFixesProbe.send("112번 보내", 12));
        assertFalse(SecurityFixesProbe.send(null, 12));
    }

    @Test
    void ipv6CountedPer64() {
        assertEquals(SecurityFixesProbe.bucket("2001:db8:1:2:aaaa::1"), SecurityFixesProbe.bucket("2001:db8:1:2:bbbb:cccc:dddd:eeee"));
        assertNotEquals(SecurityFixesProbe.bucket("2001:db8:1:2::1"), SecurityFixesProbe.bucket("2001:db8:1:3::1"));
        assertEquals("1.2.3.4", SecurityFixesProbe.bucket("1.2.3.4"));
    }
}
