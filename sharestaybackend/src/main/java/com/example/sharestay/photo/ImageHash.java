package com.example.sharestay.photo;

import javax.imageio.ImageIO;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;

/**
 * 사진 유사도 비교용 dHash(64비트).
 * 9x8 흑백으로 줄인 뒤 옆 칸보다 밝은지를 비트로 기록한다.
 * 크기 변경, 재압축, 작은 워터마크에는 거의 변하지 않아 같은 사진을 다시 올린 경우를 찾을 수 있다.
 */
public final class ImageHash {
    private ImageHash() {}

    /** 같은 사진으로 볼 해밍 거리 (64비트 중 다른 비트 수) */
    public static final int SAME_PHOTO_DISTANCE = 6;

    /** 읽을 수 없는 형식(예: webp)이면 null */
    public static Long dHash(byte[] bytes) {
        try {
            BufferedImage src = ImageIO.read(new ByteArrayInputStream(bytes));
            if (src == null) return null;
            BufferedImage small = new BufferedImage(9, 8, BufferedImage.TYPE_BYTE_GRAY);
            Graphics2D g = small.createGraphics();
            g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
            g.drawImage(src, 0, 0, 9, 8, null);
            g.dispose();
            long hash = 0;
            for (int y = 0; y < 8; y++) {
                for (int x = 0; x < 8; x++) {
                    int left = small.getRaster().getSample(x, y, 0);
                    int right = small.getRaster().getSample(x + 1, y, 0);
                    hash = (hash << 1) | (left > right ? 1 : 0);
                }
            }
            // 단색에 가까운 사진은 비교 의미가 없다
            return (hash == 0 || hash == -1L) ? null : hash;
        } catch (Exception e) {
            return null;
        }
    }

    public static int distance(long a, long b) {
        return Long.bitCount(a ^ b);
    }
}
