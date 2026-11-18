// src/lib/imageCompress.ts
// 업로드 전에 사진을 줄인다. 휴대폰 원본(5~12MB)은 서버 한도(5MB)를 넘기 쉽고 DB 저장 공간도 많이 쓴다.

const MAX_SIDE = 1920;
const QUALITY = 0.85;
const SKIP_BELOW = 600 * 1024; // 이보다 작으면 그대로 올린다

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("이미지를 읽지 못했습니다."));
    };
    img.src = url;
  });
}

/** 오른쪽 아래에 반투명 워터마크를 넣는다 (매물 사진 도용 방지) */
function drawWatermark(ctx: CanvasRenderingContext2D, w: number, h: number, text: string) {
  const size = Math.max(14, Math.round(Math.min(w, h) * 0.045));
  const pad = Math.round(size * 0.8);
  ctx.save();
  ctx.font = `800 ${size}px "Pretendard", "Apple SD Gothic Neo", "Noto Sans KR", sans-serif`;
  ctx.textAlign = "right";
  ctx.textBaseline = "bottom";
  ctx.shadowColor = "rgba(0,0,0,0.45)";
  ctx.shadowBlur = Math.round(size * 0.35);
  ctx.fillStyle = "rgba(255,255,255,0.72)";
  ctx.fillText(text, w - pad, h - pad);
  ctx.restore();
}

/**
 * 긴 변 1920px, JPEG 85%로 줄인다. 실패하면 원본을 돌려준다. GIF는 움직임 보존을 위해 그대로 둔다.
 * watermark를 주면 크기와 상관없이 다시 그려서 워터마크를 넣는다.
 */
export async function compressImage(file: File, options: { watermark?: string } = {}): Promise<File> {
  if (file.type === "image/gif") return file;
  const { watermark } = options;
  try {
    const img = await loadImage(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    if (!watermark && scale === 1 && file.size <= SKIP_BELOW) return file;
    const w = Math.round(img.naturalWidth * scale);
    const h = Math.round(img.naturalHeight * scale);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.fillStyle = "#fff"; // 투명 PNG가 JPEG에서 검게 나오지 않도록
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    if (watermark) drawWatermark(ctx, w, h, watermark);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", QUALITY));
    if (!blob) return file;
    if (!watermark && blob.size >= file.size) return file;
    const name = file.name.replace(/\.[^.]+$/, "") + ".jpg";
    return new File([blob], name, { type: "image/jpeg", lastModified: file.lastModified });
  } catch {
    return file;
  }
}
