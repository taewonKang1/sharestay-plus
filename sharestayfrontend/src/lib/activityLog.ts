// src/lib/activityLog.ts
// 검색·위치 기록을 서버에 남긴다 (관리자 대시보드 "검색·위치 기록"에서 확인).
// 같은 조건이 연달아 오면 한 번만 보내고, 실패해도 화면에는 영향을 주지 않는다.
import { api } from "./api";

const VISITOR_KEY = "sharestay.visitorId";
function visitorId() {
  try {
    return localStorage.getItem(VISITOR_KEY) ?? undefined;
  } catch {
    return undefined;
  }
}

let lastSearch = "";
let lastSearchAt = 0;

/** 검색 기록. params 는 화면에서 고른 조건 그대로 (빈 값은 빼고 보낸다) */
export function logSearch(page: string, keyword: string | null | undefined, params: Record<string, unknown>, resultCount?: number) {
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0)) continue;
    clean[k] = v;
  }
  const sig = JSON.stringify([page, keyword ?? "", clean]);
  const now = Date.now();
  if (sig === lastSearch && now - lastSearchAt < 60_000) return;
  lastSearch = sig;
  lastSearchAt = now;
  void api
    .post("/logs/search", { page, keyword: keyword?.trim() || null, params: clean, resultCount, visitorId: visitorId() })
    .catch(() => undefined);
}

let lastLoc: { lat: number; lng: number; at: number } | null = null;

const CONSENT_KEY = "sharestay.locationConsent";
/** 위치 기록 동의: "yes" | "no" | null(아직 묻지 않음) */
export function locationConsent(): "yes" | "no" | null {
  try {
    const v = localStorage.getItem(CONSENT_KEY);
    return v === "yes" || v === "no" ? v : null;
  } catch {
    return null;
  }
}
export function setLocationConsent(v: "yes" | "no") {
  try {
    localStorage.setItem(CONSENT_KEY, v);
  } catch {
    /* 저장 못 해도 이번 화면에서는 적용 */
  }
}

/** 위치 기록: 2분 안에 200m 안쪽으로만 움직였으면 다시 보내지 않는다 */
export function logLocation(page: string, lat: number, lng: number, accuracy?: number) {
  if (locationConsent() !== "yes") return; // 동의한 경우에만 기록
  const now = Date.now();
  if (lastLoc) {
    const dy = (lat - lastLoc.lat) * 111_000;
    const dx = (lng - lastLoc.lng) * 111_000 * Math.cos((lat * Math.PI) / 180);
    if (Math.hypot(dx, dy) < 200 && now - lastLoc.at < 120_000) return;
  }
  lastLoc = { lat, lng, at: now };
  void api.post("/logs/location", { page, lat, lng, accuracy, visitorId: visitorId() }).catch(() => undefined);
}
