// 주요 화면이 열리고 핵심 동작이 되는지 확인하는 읽기 전용 점검
import { expect, test, type Page } from "@playwright/test";

const roomLinks = (page: Page) => page.locator('a[href^="/rooms/"]').filter({ hasText: "원" });

async function openRooms(page: Page) {
  await page.goto("/rooms");
  await expect(roomLinks(page).first()).toBeVisible();
}

async function visiblePrices(page: Page) {
  const texts = await roomLinks(page).allInnerTexts();
  return texts
    .map((t) => t.match(/([\d,]+)원\/월/)?.[1])
    .filter((v): v is string => Boolean(v))
    .map((v) => Number(v.replace(/,/g, "")));
}

test("홈 화면이 열린다", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle(/ShareStay\+/);
  await expect(page.locator('a[href="/rooms"]').first()).toBeAttached();
  await expect(page.locator("#root")).not.toBeEmpty();
});

test("방 목록: 가격 낮은 순 정렬과 목록형 보기", async ({ page }) => {
  await openRooms(page);

  await page.getByRole("combobox", { name: "정렬 기준" }).click();
  await page.getByRole("option", { name: "가격 낮은 순" }).click();
  const prices = await visiblePrices(page);
  expect(prices.length).toBeGreaterThan(1);
  expect([...prices].sort((a, b) => a - b)).toEqual(prices);

  const listButton = page.getByRole("button", { name: "목록형으로 보기" });
  await listButton.click();
  await expect(listButton).toHaveAttribute("aria-pressed", "true");
});

test("방 상세: 공유하기 창에서 링크를 복사한다", async ({ page, context, browserName }) => {
  if (browserName === "chromium") {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  }
  await openRooms(page);
  const href = await roomLinks(page).first().getAttribute("href");
  await page.goto(href!);

  await page.getByRole("button", { name: "공유하기" }).first().click();
  const dialog = page.getByRole("dialog", { name: "공유하기" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("listitem", { name: /페이스북/ })).toBeVisible();
  await expect(dialog.getByRole("textbox", { name: "링크" })).toHaveValue(new RegExp(`${href}$`));

  await dialog.getByRole("listitem", { name: /링크 복사/ }).click();
  await expect(page.getByText("링크를 복사했어요")).toBeVisible();

  await dialog.getByRole("button", { name: "닫기" }).click();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveTitle(/\| ShareStay\+$/);
});

test("없는 주소는 404 화면을 보여 준다", async ({ page }) => {
  await page.goto("/this-page-does-not-exist");
  await expect(page.getByText("페이지를 찾을 수 없습니다")).toBeVisible();
});

test("로그인이 필요한 화면은 로그인으로 보낸다", async ({ page }) => {
  await page.goto("/messages");
  await expect(page).toHaveURL(/\/login$/);
});

test("서비스 소개와 고객센터 FAQ가 열린다", async ({ page }) => {
  await page.goto("/about");
  await expect(page.getByText("이렇게 이용해요")).toBeVisible();
  await page.goto("/faq");
  await expect(page.locator("#faq")).toBeVisible();
});

test("공유 링크 미리보기에 방 정보가 들어간다", async ({ request, baseURL }) => {
  test.skip(baseURL!.startsWith("http://localhost"), "미리보기는 Cloudflare Pages에서만 동작");
  const res = await request.get("/rooms/5", { headers: { "User-Agent": "facebookexternalhit/1.1" } });
  expect(res.ok()).toBeTruthy();
  const html = await res.text();
  expect(html).toMatch(/<meta property="og:title" content="[^"]+\| ShareStay\+"/);
  expect(html).toMatch(/<meta property="og:description" content="월 [\d,]+원/);
});

test("모바일: 화면이 가로로 넘치지 않고 메뉴가 열린다", async ({ page, isMobile }) => {
  test.skip(!isMobile, "모바일 전용");
  await openRooms(page);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  expect(overflow).toBeLessThanOrEqual(1);
  await page.getByRole("button", { name: "메뉴 열기" }).click();
  const menu = page.getByRole("navigation", { name: "모바일 메뉴" });
  await expect(menu.getByRole("link", { name: "지도로 찾기" })).toBeVisible();
  await menu.getByRole("link", { name: "고객센터" }).click();
  await expect(page).toHaveURL(/\/Contact$/i);
});

test("지역 안전도: 홈 TOP 3, 전국 표, 방 상세", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("서울 안전한 동네 TOP 3")).toBeVisible();
  await page.getByRole("button", { name: "경기" }).click();
  await expect(page.getByText("경기 안전한 동네 TOP 3")).toBeVisible();
  await expect(page.getByText(/^출처: 행정안전부 지역안전지수/)).toBeVisible();

  await page.goto("/safety-map");
  const table = page.getByRole("table", { name: "지역 안전도 표" });
  await expect(table.getByRole("row")).toHaveCount(18); // 머리줄 + 시도 17곳
  await page.getByRole("button", { name: "서울", exact: true }).click();
  await expect(table.getByRole("row")).toHaveCount(26); // 머리줄 + 서울 25개 구

  await openRooms(page);
  const href = await roomLinks(page).first().getAttribute("href");
  await page.goto(href!);
  await expect(page.getByText(/인구 1만 명당 5대 범죄 [\d,.]+건/)).toBeVisible();
});

test("비밀번호 찾기와 재설정 화면", async ({ page }) => {
  await page.goto("/forgot-password");
  await expect(page.getByRole("heading", { name: /비밀번호를 잊으셨나요\?|운영진에게 재설정 요청/ })).toBeVisible();
  await page.goto("/reset-password");
  await expect(page.getByText("링크가 올바르지 않습니다")).toBeVisible();
  await page.goto("/reset-password?token=not-a-real-token");
  await expect(page).toHaveURL(/\/reset-password$/); // 토큰은 주소창에서 지운다
  await expect(page.getByText("새 비밀번호 설정")).toBeVisible();
});
