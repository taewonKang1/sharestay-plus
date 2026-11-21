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
            BufferedImage src = readSmall(bytes);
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

    /** 짧은 변 기준 이 정도 픽셀이 남도록 건너뛰며 읽는다 (9×8로 줄일 것이라 원본 해상도가 필요 없다) */
    static final int DECODE_TARGET = 128;

    /**
     * 사진을 원본 크기로 풀지 않고 픽셀을 건너뛰며 읽는다.
     * 1,200만 화소 사진을 그대로 풀면 36MB가량을 잡지만, 이렇게 읽으면 수십 KB로 끝난다.
     */
    static BufferedImage readSmall(byte[] bytes) throws java.io.IOException {
        try (javax.imageio.stream.ImageInputStream in = ImageIO.createImageInputStream(new ByteArrayInputStream(bytes))) {
            if (in == null) return null;
            java.util.Iterator<javax.imageio.ImageReader> readers = ImageIO.getImageReaders(in);
            if (!readers.hasNext()) return null;
            javax.imageio.ImageReader reader = readers.next();
            try {
                reader.setInput(in, true, true);
                int shortSide = Math.min(reader.getWidth(0), reader.getHeight(0));
                int step = Math.max(1, shortSide / DECODE_TARGET);
                javax.imageio.ImageReadParam param = reader.getDefaultReadParam();
                param.setSourceSubsampling(step, step, 0, 0);
                return reader.read(0, param);
            } finally {
                reader.dispose();
            }
        }
    }

    public static int distance(long a, long b) {
        return Long.bitCount(a ^ b);
    }
}
