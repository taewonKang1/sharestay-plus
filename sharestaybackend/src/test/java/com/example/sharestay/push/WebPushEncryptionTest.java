package com.example.sharestay.push;

import static org.junit.jupiter.api.Assertions.*;

import java.nio.charset.StandardCharsets;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.Security;
import java.security.spec.ECGenParameterSpec;
import java.util.Base64;
import nl.martijndwars.webpush.Encoding;
import nl.martijndwars.webpush.Notification;
import nl.martijndwars.webpush.Utils;
import org.bouncycastle.jce.interfaces.ECPrivateKey;
import org.bouncycastle.jce.interfaces.ECPublicKey;
import org.bouncycastle.jce.provider.BouncyCastleProvider;
import org.junit.jupiter.api.Test;

/** 서버 키 생성과 알림 암호화(aes128gcm)·VAPID 서명이 이 환경에서 동작하는지 */
class WebPushEncryptionTest {

    private static KeyPair ec() throws Exception {
        KeyPairGenerator g = KeyPairGenerator.getInstance("ECDH", BouncyCastleProvider.PROVIDER_NAME);
        g.initialize(new ECGenParameterSpec("prime256v1"));
        return g.generateKeyPair();
    }

    @Test
    void encryptsAndSignsPush() throws Exception {
        if (Security.getProvider("BC") == null) Security.addProvider(new BouncyCastleProvider());
        Base64.Encoder enc = Base64.getUrlEncoder().withoutPadding();
        KeyPair server = ec();
        String pub = enc.encodeToString(Utils.encode((ECPublicKey) server.getPublic()));
        String priv = enc.encodeToString(Utils.encode((ECPrivateKey) server.getPrivate()));
        assertEquals(87, pub.length());

        KeyPair browser = ec();
        String p256dh = enc.encodeToString(Utils.encode((ECPublicKey) browser.getPublic()));
        byte[] authBytes = new byte[16];
        new java.security.SecureRandom().nextBytes(authBytes);
        String auth = enc.encodeToString(authBytes);

        var client = new nl.martijndwars.webpush.PushService(pub, priv, "https://sharestay.dpdns.org");
        var n = new Notification("https://fcm.googleapis.com/fcm/send/test", p256dh, auth,
                "{\"title\":\"테스트\"}".getBytes(StandardCharsets.UTF_8));
        var post = client.preparePost(n, Encoding.AES128GCM);
        assertNotNull(post.getFirstHeader("Authorization"));
        assertTrue(post.getFirstHeader("Authorization").getValue().startsWith("vapid t="));
        assertEquals("aes128gcm", post.getFirstHeader("Content-Encoding").getValue());
        assertTrue(post.getEntity().getContentLength() > 16);
    }
}
