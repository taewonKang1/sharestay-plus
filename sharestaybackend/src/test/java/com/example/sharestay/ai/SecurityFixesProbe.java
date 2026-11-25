package com.example.sharestay.ai;

public class SecurityFixesProbe {
    public static boolean send(String t, long id) { return AiChatService.staffAskedToSend(t, id); }
    public static String bucket(String ip) { return AiController.ipBucket(ip); }
}
