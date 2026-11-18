// src/lib/presence.ts
// 로그인한 회원의 접속 상태와 브라우저가 알려 주는 접속 환경을 서버에 알린다 (관리자 페이지 '접속 중' 표시용).
// 권한 요청 없이 브라우저가 공개하는 값만 보낸다. 입력 내용·위치·카메라 등은 수집하지 않는다.
import { api } from "./api";

type Nav = Navigator & {
  deviceMemory?: number;
  connection?: { effectiveType?: string; downlink?: number; rtt?: number; saveData?: boolean };
  userAgentData?: {
    brands?: { brand: string; version: string }[];
    mobile?: boolean;
    platform?: string;
    getHighEntropyValues?: (hints: string[]) => Promise<Record<string, string>>;
  };
};

const SESSION_KEY = "sharestay.session";
let highEntropy: Record<string, string> | null = null;

function session() {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    const s = raw ? JSON.parse(raw) : null;
    if (s) return s as { start: string; views: number; landing: string; referrer: string; utm: string };
    const q = new URLSearchParams(location.search);
    const utm = ["utm_source", "utm_medium", "utm_campaign"].map((k) => q.get(k)).filter(Boolean).join("/");
    const fresh = { start: new Date().toISOString(), views: 0, landing: location.pathname, referrer: document.referrer, utm };
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(fresh));
    return fresh;
  } catch {
    return { start: "", views: 0, landing: location.pathname, referrer: document.referrer, utm: "" };
  }
}

function countView() {
  try {
    const s = session();
    s.views += 1;
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(s));
  } catch {
    /* 저장 못 해도 괜찮다 */
  }
}

async function loadHighEntropy() {
  const ua = (navigator as Nav).userAgentData;
  if (highEntropy || !ua?.getHighEntropyValues) return;
  try {
    highEntropy = await ua.getHighEntropyValues(["platformVersion", "model", "architecture"]);
  } catch {
    highEntropy = {};
  }
}

function collect(): Record<string, string> {
  const n = navigator as Nav;
  const s = session();
  const mq = (q: string) => window.matchMedia?.(q).matches;
  const out: Record<string, string | number | boolean | undefined> = {
    path: location.pathname + location.search,
    title: document.title,
    screen: `${screen.width}x${screen.height}`,
    viewport: `${window.innerWidth}x${window.innerHeight}`,
    pixelRatio: window.devicePixelRatio,
    colorDepth: screen.colorDepth,
    orientation: screen.orientation?.type,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    tzOffset: -new Date().getTimezoneOffset() / 60,
    language: n.language,
    languages: n.languages?.slice(0, 5).join(","),
    platform: n.platform,
    cores: n.hardwareConcurrency,
    memoryGb: n.deviceMemory,
    touchPoints: n.maxTouchPoints,
    network: n.connection?.effectiveType,
    downlinkMbps: n.connection?.downlink,
    rttMs: n.connection?.rtt,
    saveData: n.connection?.saveData,
    cookies: n.cookieEnabled,
    doNotTrack: n.doNotTrack ?? undefined,
    theme: mq("(prefers-color-scheme: dark)") ? "dark" : "light",
    reducedMotion: mq("(prefers-reduced-motion: reduce)"),
    standalone: mq("(display-mode: standalone)"),
    referrer: s.referrer,
    landing: s.landing,
    utm: s.utm,
    sessionStart: s.start,
    pageViews: s.views,
    visible: document.visibilityState === "visible",
    uaBrands: n.userAgentData?.brands?.map((b) => `${b.brand} ${b.version}`).join(", "),
    uaMobile: n.userAgentData?.mobile,
    uaPlatform: n.userAgentData?.platform,
    uaPlatformVersion: highEntropy?.platformVersion,
    uaModel: highEntropy?.model,
    uaArch: highEntropy?.architecture,
  };
  const params: Record<string, string> = {};
  for (const [k, v] of Object.entries(out)) {
    if (v !== undefined && v !== null && v !== "") params[k] = String(v);
  }
  return params;
}

/** 비회원 방문자 ID: 브라우저마다 무작위 값 (개인을 알아낼 수 있는 값이 아님) */
const VISITOR_KEY = "sharestay.visitorId";
function visitorId() {
  try {
    let v = localStorage.getItem(VISITOR_KEY);
    if (!v) {
      v = (crypto.randomUUID?.() ?? `${Date.now()}${Math.random()}`).replace(/[^A-Za-z0-9]/g, "").slice(0, 24);
      localStorage.setItem(VISITOR_KEY, v);
    }
    return v;
  } catch {
    return "";
  }
}

let last = 0;
let lastMode: boolean | null = null;
export async function sendPresence(loggedIn: boolean, force = false) {
  const now = Date.now();
  if (!force && lastMode === loggedIn && now - last < 20_000) return;
  last = now;
  lastMode = loggedIn;
  await loadHighEntropy();
  const params = { ...collect(), vid: visitorId() };
  try {
    // 로그인했으면 회원 접속, 아니면 비회원 방문으로 알린다
    await api.get(loggedIn ? "/users/me/ping" : "/presence/visit", { params });
  } catch {
    /* 실패해도 화면에는 영향 없음 */
  }
}

/** 페이지를 옮길 때 */
export function presencePageView(loggedIn: boolean) {
  countView();
  void sendPresence(loggedIn, true);
}

/** 1분마다, 탭이 보일 때만 */
export function startPresence(loggedIn: boolean): () => void {
  const tick = () => {
    if (document.visibilityState === "visible") void sendPresence(loggedIn);
  };
  const timer = window.setInterval(tick, 60_000);
  document.addEventListener("visibilitychange", tick);
  return () => {
    window.clearInterval(timer);
    document.removeEventListener("visibilitychange", tick);
  };
}
