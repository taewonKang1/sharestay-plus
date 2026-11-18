// src/lib/video.ts
/** YouTube·Vimeo 주소를 개인정보 보호 모드 임베드 주소로 바꾼다 */
export function toEmbedUrl(url?: string | null): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^(www|m)\./, "");
    let id: string | null = null;
    if (host === "youtu.be") id = u.pathname.slice(1);
    else if (host === "youtube.com") {
      if (u.pathname === "/watch") id = u.searchParams.get("v");
      else {
        const m = u.pathname.match(/^\/(shorts|embed)\/([^/]+)/);
        id = m ? m[2] : null;
      }
    }
    if (id && /^[A-Za-z0-9_-]{6,20}$/.test(id)) return `https://www.youtube-nocookie.com/embed/${id}`;
    if (host === "vimeo.com") {
      const m = u.pathname.match(/^\/(\d{5,12})/);
      if (m) return `https://player.vimeo.com/video/${m[1]}?dnt=1`;
    }
  } catch {
    /* 잘못된 주소 */
  }
  return null;
}
