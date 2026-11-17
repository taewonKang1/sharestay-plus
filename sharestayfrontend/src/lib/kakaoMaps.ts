// src/lib/kakaoMaps.ts
// 카카오 지도 SDK는 지도가 필요한 화면에서만 한 번 불러온다 (모든 페이지 첫 화면을 막지 않도록)
import { useEffect, useState } from "react";

const KEY = import.meta.env.VITE_KAKAO_JS_KEY as string | undefined;
let loading: Promise<boolean> | null = null;

// 타입 정의상 window.kakao는 항상 있는 것으로 되어 있어, 실제 로드 여부는 느슨한 타입으로 확인한다
type MaybeKakao = { maps?: { load?: (cb: () => void) => void; services?: unknown; LatLng?: unknown } };
const sdk = () => (window as unknown as { kakao?: MaybeKakao }).kakao;

function sdkReady() {
  return Boolean(sdk()?.maps?.services && sdk()?.maps?.LatLng);
}

export function loadKakaoMaps(): Promise<boolean> {
  if (sdkReady()) return Promise.resolve(true);
  if (!KEY) return Promise.resolve(false);
  if (!loading) {
    loading = new Promise<boolean>((resolve) => {
      const done = () => sdk()!.maps!.load!(() => resolve(true));
      if (sdk()?.maps?.load) {
        done();
        return;
      }
      const script = document.createElement("script");
      script.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${KEY}&libraries=services,clusterer,drawing&autoload=false`;
      script.async = true;
      script.onload = () => (sdk()?.maps?.load ? done() : resolve(false));
      script.onerror = () => {
        loading = null;
        resolve(false);
      };
      document.head.appendChild(script);
    });
  }
  return loading;
}

export type KakaoStatus = "loading" | "ready" | "error";

/** 컴포넌트에서 SDK 준비 상태를 받아 effect 의존성에 넣는다 */
export function useKakaoMaps(): KakaoStatus {
  const [status, setStatus] = useState<KakaoStatus>(() => (sdkReady() ? "ready" : "loading"));
  useEffect(() => {
    if (status !== "loading") return;
    let alive = true;
    loadKakaoMaps().then((ok) => alive && setStatus(ok ? "ready" : "error"));
    return () => {
      alive = false;
    };
  }, [status]);
  return status;
}
