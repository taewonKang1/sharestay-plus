// src/lib/share.ts
// 공유하기: 카카오톡, SNS, 링크 복사, 기기 공유 시트

export interface SharePayload {
  url: string;
  title: string;
  description?: string;
  imageUrl?: string;
}

const KAKAO_SDK_URL = "https://t1.kakaocdn.net/kakao_js_sdk/2.7.5/kakao.min.js";
const KAKAO_SDK_INTEGRITY = "sha384-dok87au0gKqJdxs7msEdBPNnKSRT+/mhTVzq+qOhcL464zXwvcrpjeWvyj1kCdq6";

interface KakaoSdk {
  init: (key: string) => void;
  isInitialized: () => boolean;
  Share: { sendDefault: (settings: Record<string, unknown>) => void };
}

declare global {
  interface Window {
    Kakao?: KakaoSdk;
  }
}

let kakaoLoading: Promise<KakaoSdk> | null = null;

export const kakaoShareAvailable = () => Boolean(import.meta.env.VITE_KAKAO_JS_KEY);

function loadKakao(): Promise<KakaoSdk> {
  const key = import.meta.env.VITE_KAKAO_JS_KEY as string | undefined;
  if (!key) return Promise.reject(new Error("카카오 키가 설정되지 않았습니다."));
  const ready = (sdk: KakaoSdk) => {
    if (!sdk.isInitialized()) sdk.init(key);
    return sdk;
  };
  if (window.Kakao?.Share) return Promise.resolve(ready(window.Kakao));
  if (!kakaoLoading) {
    kakaoLoading = new Promise<KakaoSdk>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = KAKAO_SDK_URL;
      script.integrity = KAKAO_SDK_INTEGRITY;
      script.crossOrigin = "anonymous";
      script.async = true;
      script.onload = () => (window.Kakao ? resolve(ready(window.Kakao)) : reject(new Error("카카오 SDK 로드 실패")));
      script.onerror = () => {
        kakaoLoading = null;
        reject(new Error("카카오 SDK 로드 실패"));
      };
      document.head.appendChild(script);
    });
  }
  return kakaoLoading;
}

/** 카카오톡 공유 시트를 연다. 이미지 주소는 http(s) 절대 주소여야 한다. */
export async function shareToKakao(p: SharePayload) {
  const sdk = await loadKakao();
  const link = { mobileWebUrl: p.url, webUrl: p.url };
  sdk.Share.sendDefault({
    objectType: "feed",
    content: {
      title: p.title,
      description: p.description ?? "",
      imageUrl: absoluteImageUrl(p.imageUrl) ?? `${window.location.origin}/og-image.png`,
      link,
    },
    buttons: [{ title: "자세히 보기", link }],
  });
}

export function absoluteImageUrl(url?: string | null) {
  if (!url) return undefined;
  if (/^https?:\/\//i.test(url)) return url;
  if (url.startsWith("/api/")) {
    const apiBase = String(import.meta.env.VITE_API_BASE ?? "").replace(/\/api\/?$/, "");
    return apiBase ? `${apiBase}${url}` : undefined;
  }
  return undefined;
}

const enc = encodeURIComponent;

export const shareTargets = {
  facebook: (p: SharePayload) => `https://www.facebook.com/sharer/sharer.php?u=${enc(p.url)}`,
  x: (p: SharePayload) => `https://twitter.com/intent/tweet?url=${enc(p.url)}&text=${enc(p.title)}`,
  naver: (p: SharePayload) => `https://share.naver.com/web/shareView?url=${enc(p.url)}&title=${enc(p.title)}`,
  band: (p: SharePayload) =>
    `https://band.us/plugin/share?body=${enc(`${p.title}\n${p.url}`)}&route=${enc(window.location.host)}`,
  email: (p: SharePayload) =>
    `mailto:?subject=${enc(`[ShareStay+] ${p.title}`)}&body=${enc(
      `${p.description ? `${p.description}\n\n` : ""}${p.url}`
    )}`,
};

export function openSharePopup(url: string) {
  const w = 600;
  const h = 640;
  const left = Math.max(0, window.screenX + (window.outerWidth - w) / 2);
  const top = Math.max(0, window.screenY + (window.outerHeight - h) / 2);
  const popup = window.open(url, "sharestay-share", `width=${w},height=${h},left=${left},top=${top}`);
  if (popup) popup.opener = null;
  else window.open(url, "_blank", "noopener,noreferrer");
}

export const nativeShareAvailable = () => typeof navigator !== "undefined" && typeof navigator.share === "function";

/** 기기 공유 시트. 사용자가 닫으면 false */
export async function shareNative(p: SharePayload) {
  try {
    await navigator.share({ title: p.title, text: p.description, url: p.url });
    return true;
  } catch {
    return false;
  }
}

export async function copyText(text: string) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* 아래 방식으로 재시도 */
  }
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.appendChild(area);
  area.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  document.body.removeChild(area);
  return ok;
}

export function roomSharePayload(room: {
  code?: string | null;
  roomId?: number | string | null;
  id?: number | string | null;
  title: string;
  address?: string | null;
  rentPrice?: number | null;
  deposit?: number | null;
  type?: string | null;
  imageUrl?: string | null;
}): SharePayload {
  const id = room.code || room.roomId || room.id;
  const parts: string[] = [];
  if (room.rentPrice) parts.push(`월 ${Math.round(Number(room.rentPrice)).toLocaleString()}원`);
  if (room.deposit) parts.push(`보증금 ${Math.round(Number(room.deposit)).toLocaleString()}원`);
  if (room.type) parts.push(room.type);
  if (room.address) parts.push(room.address);
  return {
    url: `${window.location.origin}/rooms/${id}`,
    title: room.title,
    description: parts.join(" · "),
    imageUrl: absoluteImageUrl(room.imageUrl),
  };
}
