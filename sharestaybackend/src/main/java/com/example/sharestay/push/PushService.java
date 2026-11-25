package com.example.sharestay.push;

import com.example.sharestay.adminsettings.AppSetting;
import com.example.sharestay.adminsettings.AppSettingRepository;
import com.google.gson.Gson;
import java.nio.charset.StandardCharsets;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.Security;
import java.security.spec.ECGenParameterSpec;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import nl.martijndwars.webpush.Notification;
import nl.martijndwars.webpush.Utils;
import org.bouncycastle.jce.provider.BouncyCastleProvider;
import org.bouncycastle.jce.interfaces.ECPrivateKey;
import org.bouncycastle.jce.interfaces.ECPublicKey;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 웹 푸시 알림. 서버 키(VAPID)는 처음 쓸 때 만들어 DB 설정에 보관한다 (저장소·환경변수·로그에 남기지 않음).
 * 보내기는 별도 스레드에서 하므로 메시지 전송 등 원래 요청을 늦추지 않는다.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class PushService {

    private static final String PUB = "vapid_public_key";
    private static final String PRIV = "vapid_private_key";
    private static final String SUBJECT = "https://sharestay.dpdns.org";

    private final AppSettingRepository settings;
    private final PushSubscriptionRepository subscriptions;
    private final ExecutorService sender = Executors.newFixedThreadPool(2, r -> {
        Thread t = new Thread(r, "web-push");
        t.setDaemon(true);
        return t;
    });
    private final Gson gson = new Gson();
    private volatile nl.martijndwars.webpush.PushService client;
    private volatile String publicKey;

    static {
        if (Security.getProvider(BouncyCastleProvider.PROVIDER_NAME) == null) Security.addProvider(new BouncyCastleProvider());
    }

    /** 화면이 구독할 때 쓰는 공개 키 */
    public synchronized String publicKey() {
        if (publicKey == null) init();
        return publicKey;
    }

    private synchronized void init() {
        if (client != null) return;
        try {
            String pub = settings.findById(PUB).map(AppSetting::getValue).orElse(null);
            String priv = settings.findById(PRIV).map(AppSetting::getValue).orElse(null);
            if (pub == null || priv == null) {
                KeyPairGenerator g = KeyPairGenerator.getInstance("ECDH", BouncyCastleProvider.PROVIDER_NAME);
                g.initialize(new ECGenParameterSpec("prime256v1"));
                KeyPair kp = g.generateKeyPair();
                Base64.Encoder enc = Base64.getUrlEncoder().withoutPadding();
                pub = enc.encodeToString(Utils.encode((ECPublicKey) kp.getPublic()));
                priv = enc.encodeToString(Utils.encode((ECPrivateKey) kp.getPrivate()));
                save(PUB, pub);
                save(PRIV, priv);
                log.info("웹 푸시 서버 키를 새로 만들었습니다");
            }
            client = new nl.martijndwars.webpush.PushService(pub, priv, SUBJECT);
            publicKey = pub;
        } catch (Exception e) {
            throw new IllegalStateException("푸시 알림을 준비하지 못했습니다.", e);
        }
    }

    private void save(String key, String value) {
        AppSetting s = settings.findById(key).orElseGet(() -> new AppSetting(key));
        s.update(value, "system");
        settings.save(s);
    }

    @Transactional
    public void subscribe(Long userId, String endpoint, String p256dh, String auth, String deviceName) {
        if (endpoint == null || endpoint.length() > 700 || !isPushServiceUrl(endpoint)) throw new IllegalArgumentException("알림 주소가 올바르지 않습니다.");
        if (p256dh == null || auth == null || p256dh.length() > 200 || auth.length() > 100) throw new IllegalArgumentException("알림 키가 올바르지 않습니다.");
        if (subscriptions.countByUserId(userId) > 20) throw new IllegalArgumentException("알림을 받는 기기가 너무 많습니다. 안 쓰는 기기에서 알림을 꺼 주세요.");
        String dn = deviceName == null ? null : (deviceName.length() > 60 ? deviceName.substring(0, 60) : deviceName);
        subscriptions.findByEndpoint(endpoint).ifPresentOrElse(
                s -> { s.reassign(userId, p256dh, auth, dn); subscriptions.save(s); },
                () -> subscriptions.save(new PushSubscription(userId, endpoint, p256dh, auth, dn, com.example.sharestay.loginlog.LoginRecordService.now())));
    }

    /** 내 기기 구독만 지운다 */
    public void unsubscribe(Long userId, String endpoint) {
        if (endpoint != null && userId != null) subscriptions.deleteByEndpointAndUserId(endpoint, userId);
    }

    /** 브라우저 푸시 서비스 주소만 받는다 (임의 주소로 서버가 요청을 보내지 않게) */
    static boolean isPushServiceUrl(String endpoint) {
        try {
            java.net.URI u = new java.net.URI(endpoint);
            if (!"https".equals(u.getScheme()) || u.getPort() != -1 || u.getUserInfo() != null) return false;
            String h = u.getHost();
            if (h == null) return false;
            h = h.toLowerCase(java.util.Locale.ROOT);
            return h.equals("fcm.googleapis.com") || h.equals("android.googleapis.com")
                    || h.endsWith(".push.services.mozilla.com") || h.equals("updates.push.services.mozilla.com")
                    || h.endsWith(".notify.windows.com")
                    || h.equals("web.push.apple.com") || h.endsWith(".push.apple.com");
        } catch (Exception e) {
            return false;
        }
    }

    public long deviceCount(Long userId) {
        return subscriptions.countByUserId(userId);
    }

    /** 회원의 모든 기기로 알림 (없으면 아무 일 없음) */
    public void sendToUser(Long userId, String title, String body, String url, String tag) {
        if (userId == null) return;
        List<PushSubscription> subs = subscriptions.findByUserId(userId);
        if (subs.isEmpty()) return;
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("title", title);
        payload.put("body", body == null ? "" : (body.length() > 140 ? body.substring(0, 140) + "…" : body));
        payload.put("url", url == null ? "/" : url);
        if (tag != null) payload.put("tag", tag);
        byte[] bytes = gson.toJson(payload).getBytes(StandardCharsets.UTF_8);
        sender.submit(() -> {
            try {
                if (client == null) init();
            } catch (Exception e) {
                log.warn("푸시 준비 실패: {}", e.getMessage());
                return;
            }
            for (PushSubscription s : subs) {
                try {
                    var res = client.send(new Notification(s.getEndpoint(), s.getP256dh(), s.getAuth(), bytes));
                    int code = res.getStatusLine().getStatusCode();
                    // 404·410: 브라우저가 구독을 없앰 → 지운다
                    if (code == 404 || code == 410) subscriptions.deleteByEndpoint(s.getEndpoint());
                    else if (code >= 400) log.warn("푸시 전송 실패 {} ({})", code, s.getDeviceName());
                } catch (Exception e) {
                    log.warn("푸시 전송 오류: {}", e.getMessage());
                }
            }
        });
    }
}
