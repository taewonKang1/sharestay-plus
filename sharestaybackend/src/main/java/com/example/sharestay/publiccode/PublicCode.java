package com.example.sharestay.publiccode;

import java.security.SecureRandom;

/**
 * 화면·주소에 보여 줄 짧은 코드 (예: 방 R7KX3Q9M, 회원 M4HZ82PD).
 * 내부 번호(TiDB AUTO_INCREMENT)는 서버마다 3만 단위로 묶어 나눠 주기 때문에 건너뛰므로,
 * 사용자에게는 이 코드를 보여 준다. 헷갈리는 글자(0/O, 1/I/L, U)는 쓰지 않는다.
 */
public final class PublicCode {
    private PublicCode() {}

    private static final char[] ALPHABET = "23456789ABCDEFGHJKMNPQRSTVWXYZ".toCharArray();
    private static final SecureRandom RANDOM = new SecureRandom();
    public static final int LENGTH = 7;

    public static String generate(char prefix) {
        char[] out = new char[LENGTH + 1];
        out[0] = prefix;
        for (int i = 1; i <= LENGTH; i++) out[i] = ALPHABET[RANDOM.nextInt(ALPHABET.length)];
        return new String(out);
    }

    public static boolean looksLike(String value, char prefix) {
        if (value == null || value.length() != LENGTH + 1 || Character.toUpperCase(value.charAt(0)) != prefix) return false;
        for (int i = 1; i < value.length(); i++) {
            if (new String(ALPHABET).indexOf(Character.toUpperCase(value.charAt(i))) < 0) return false;
        }
        return true;
    }
}
