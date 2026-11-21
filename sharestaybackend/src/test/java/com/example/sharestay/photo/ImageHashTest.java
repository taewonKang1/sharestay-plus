package com.example.sharestay.photo;

import static org.junit.jupiter.api.Assertions.*;

import java.awt.Color;
import java.awt.GradientPaint;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;

class ImageHashTest {

    private static byte[] jpeg(int w, int h) throws Exception {
        BufferedImage img = new BufferedImage(w, h, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = img.createGraphics();
        g.setPaint(new GradientPaint(0, 0, Color.WHITE, w, h, Color.DARK_GRAY));
        g.fillRect(0, 0, w, h);
        g.setColor(Color.RED);
        g.fillOval(w / 4, h / 4, w / 3, h / 2);
        g.setColor(Color.BLUE);
        g.fillRect(w * 2 / 3, h / 8, w / 5, h / 3);
        g.dispose();
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(img, "jpg", out);
        return out.toByteArray();
    }

    @Test
    void decodesLargePhotoAtSmallSize() throws Exception {
        BufferedImage small = ImageHash.readSmall(jpeg(4000, 3000));
        assertNotNull(small);
        assertTrue(small.getWidth() <= 4000 / 23 + 1 && small.getHeight() >= ImageHash.DECODE_TARGET,
                "원본 크기로 풀지 않아야 한다: " + small.getWidth() + "x" + small.getHeight());
    }

    @Test
    void samePictureAtDifferentSizesStillMatches() throws Exception {
        Long big = ImageHash.dHash(jpeg(4000, 3000));
        Long mid = ImageHash.dHash(jpeg(1200, 900));
        assertNotNull(big);
        assertNotNull(mid);
        assertTrue(ImageHash.distance(big, mid) <= ImageHash.SAME_PHOTO_DISTANCE,
                "같은 사진은 크기가 달라도 같은 사진으로 판단해야 한다: " + ImageHash.distance(big, mid));
    }

    @Test
    void unreadableReturnsNull() {
        assertNull(ImageHash.dHash(new byte[]{1, 2, 3}));
    }
}
