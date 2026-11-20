// Cloudflare Pages Function: /rooms/:id
// 카카오톡·페이스북·X 등이 링크 미리보기를 만들 때 방 제목·가격·사진이 보이도록
// 크롤러 요청에 한해 index.html의 미리보기 태그를 방 정보로 바꿔 준다.
// 일반 사용자는 기다리지 않도록 그대로 index.html을 받는다.

const DEFAULT_API_BASE = "https://api.sharestay.dpdns.org/api";
const CRAWLER =
  /kakaotalk-scrap|facebookexternalhit|facebookcatalog|twitterbot|slackbot|discordbot|telegrambot|whatsapp|linkedinbot|yeti|daumoa|googlebot|bingbot|applebot|pinterest|skypeuripreview|embedly|scrap|preview/i;
const API_TIMEOUT_MS = 6000;
const CACHE_SECONDS = 3600;

function won(value) {
  const n = Math.round(Number(value));
  return Number.isFinite(n) && n > 0 ? `${n.toLocaleString("ko-KR")}원` : null;
}

function absoluteImage(url, apiBase, origin) {
  if (typeof url !== "string" || !url) return `${origin}/og-image.png`;
  if (/^https?:\/\//i.test(url)) return url;
  if (url.startsWith("/api/")) return apiBase.replace(/\/api\/?$/, "") + url;
  return `${origin}/og-image.png`;
}

async function fetchRoom(id, apiBase, ctx) {
  const apiUrl = `${apiBase.replace(/\/$/, "")}/rooms/${id}`;
  const cache = caches.default;
  const cacheKey = new Request(`https://og-cache.sharestay/rooms/${id}`);
  const cached = await cache.match(cacheKey);
  if (cached) return cached.json();

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), API_TIMEOUT_MS);
  try {
    const res = await fetch(apiUrl, { signal: controller.signal, headers: { Accept: "application/json" } });
    if (!res.ok) return null;
    const room = await res.json();
    const picked = {
      id: room.id,
      title: room.title,
      rentPrice: room.rentPrice,
      deposit: room.deposit,
      address: room.address,
      type: room.type,
      description: room.description,
      imageUrl: Array.isArray(room.imageUrls) ? room.imageUrls[0] : null,
    };
    ctx.waitUntil(
      cache.put(
        cacheKey,
        new Response(JSON.stringify(picked), {
          headers: { "Content-Type": "application/json", "Cache-Control": `public, max-age=${CACHE_SECONDS}` },
        })
      )
    );
    return picked;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function onRequestGet(ctx) {
  const { request, env, params } = ctx;
  const page = await env.ASSETS.fetch(new URL("/", request.url));
  const id = String(params.id ?? "");
  const ua = request.headers.get("user-agent") ?? "";
  if (!/^[A-Za-z0-9]{1,16}$/.test(id) || !CRAWLER.test(ua)) return page;

  const apiBase = env.VITE_API_BASE || DEFAULT_API_BASE;
  const room = await fetchRoom(id, apiBase, ctx);
  if (!room || !room.title) return page;

  const origin = new URL(request.url).origin;
  const pageUrl = `${origin}/rooms/${id}`;
  const facts = [
    won(room.rentPrice) && `월 ${won(room.rentPrice)}`,
    won(room.deposit) && `보증금 ${won(room.deposit)}`,
    room.type,
    room.address,
  ].filter(Boolean);
  const summary = facts.join(" · ");
  const intro = typeof room.description === "string" ? room.description.replace(/\s+/g, " ").trim().slice(0, 80) : "";
  const description = [summary, intro].filter(Boolean).join(" — ") || "ShareStay+에서 방과 룸메이트를 찾아보세요.";
  const title = `${room.title} | ShareStay+`;
  const image = absoluteImage(room.imageUrl, apiBase, origin);

  const set = (value) => ({ element: (el) => el.setAttribute("content", value) });
  return new HTMLRewriter()
    .on("title", { element: (el) => el.setInnerContent(title) })
    .on('meta[name="description"]', set(description))
    .on('meta[property="og:title"]', set(title))
    .on('meta[property="og:description"]', set(description))
    .on('meta[property="og:url"]', set(pageUrl))
    .on('meta[property="og:image"]', set(image))
    .on('meta[property="og:image:width"], meta[property="og:image:height"]', {
      element: (el) => {
        if (!image.endsWith("/og-image.png")) el.remove();
      },
    })
    .on("head", { element: (el) => el.append(`<link rel="canonical" href="${pageUrl}" />`, { html: true }) })
    .on('meta[property="og:type"]', set("article"))
    .on('meta[name="twitter:title"]', set(title))
    .on('meta[name="twitter:description"]', set(description))
    .on('meta[name="twitter:image"]', set(image))
    .transform(page);
}
