// /sitemap.xml : 공개 페이지와 모든 방·룸메이트 글 주소 목록 (구글 검색 등록용). 1시간 캐시.
const DEFAULT_API_BASE = "https://api.sharestay.dpdns.org/api";
const STATIC = ["/", "/rooms", "/RoomMap", "/roommates", "/safety-map", "/lifestyle", "/guide", "/faq", "/about", "/Contact", "/terms", "/privacy"];
const esc = (s) => String(s).replace(/[<>&'"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[c]);

export async function onRequestGet(ctx) {
  const { request, env } = ctx;
  const origin = new URL(request.url).origin;
  const cache = caches.default;
  const key = new Request(`${origin}/sitemap.xml`);
  const hit = await cache.match(key);
  if (hit) return hit;

  let data = { rooms: [], roommatePosts: [] };
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 15000);
    const res = await fetch(`${(env.VITE_API_BASE || DEFAULT_API_BASE).replace(/\/$/, "")}/public/sitemap`, { signal: ctl.signal });
    clearTimeout(t);
    if (res.ok) data = await res.json();
  } catch {
    /* 목록을 못 받아도 기본 페이지는 내보낸다 */
  }
  const url = (path, lastmod, pri) =>
    `<url><loc>${esc(origin + path)}</loc>${lastmod ? `<lastmod>${esc(lastmod)}</lastmod>` : ""}${pri ? `<priority>${pri}</priority>` : ""}</url>`;
  const items = [
    ...STATIC.map((p) => url(p, "", p === "/" ? "1.0" : "0.8")),
    ...(data.rooms || []).map((r) => url(`/rooms/${encodeURIComponent(r.code)}`, r.lastmod, "0.6")),
    ...(data.roommatePosts || []).map((r) => url(`/roommates/${encodeURIComponent(r.code)}`, r.lastmod, "0.5")),
  ];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${items.join("\n")}\n</urlset>\n`;
  const out = new Response(xml, { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
  if ((data.rooms || []).length) ctx.waitUntil(cache.put(key, out.clone()));
  return out;
}
