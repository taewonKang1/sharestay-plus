// Cloudflare Pages Function: /assets/*
// 없는 파일을 요청하면 Pages의 SPA 규칙(/* → index.html) 때문에 HTML이 내려가고,
// /assets/* 의 1년 캐시 헤더가 붙어 엣지에 '잘못된 JS'로 오래 남는다 (배포 직후 자주 생김).
// 그래서 /assets/* 에서 HTML이 나오면 캐시하지 않는 404로 바꾼다.
export async function onRequest({ request, env }) {
  const res = await env.ASSETS.fetch(request);
  const type = res.headers.get("content-type") || "";
  if (type.includes("text/html")) {
    return new Response("Not found", {
      status: 404,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    });
  }
  return res;
}
