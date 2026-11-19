package com.example.sharestay.push;

import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/** 저장이 끝난 뒤(커밋 후)에 푸시를 보낸다. 실패해도 원래 작업에는 영향 없음 */
@Component
@RequiredArgsConstructor
public class Notifier {

    private final PushService pushService;

    public void notifyUser(Long userId, String title, String body, String url, String tag) {
        if (userId == null) return;
        Runnable send = () -> {
            try {
                pushService.sendToUser(userId, title, body, url, tag);
            } catch (Exception ignored) {
                // 알림 실패는 무시
            }
        };
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    send.run();
                }
            });
        } else {
            send.run();
        }
    }
}
