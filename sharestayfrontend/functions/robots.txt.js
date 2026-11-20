// /robots.txt : 검색엔진이 공개 페이지만 모으도록 안내하고 사이트맵 위치를 알려 준다.
export function onRequestGet({ request }) {
  const origin = new URL(request.url).origin;
  const body = `User-agent: *
Allow: /
Disallow: /admin
Disallow: /profile
Disallow: /messages
Disallow: /ai
Disallow: /move-in/
Disallow: /edit-room/
Disallow: /list-room
Disallow: /roommates/new
Disallow: /login-success
Disallow: /reset-password

Sitemap: ${origin}/sitemap.xml
`;
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
}
