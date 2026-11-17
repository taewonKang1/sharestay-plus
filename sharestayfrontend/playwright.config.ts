// E2E 테스트 설정
// 로컬:  npm run test:e2e              (vite 개발 서버 + 로컬 백엔드 필요)
// 배포:  E2E_BASE_URL=https://sharestay.dpdns.org npm run test:e2e
// 테스트는 데이터를 만들거나 지우지 않는 읽기 전용 점검만 한다.
import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:5173";
const isLocal = baseURL.startsWith("http://localhost");

export default defineConfig({
  testDir: "./e2e",
  timeout: 90_000,
  expect: { timeout: 60_000 },
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"]],
  use: {
    baseURL,
    locale: "ko-KR",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: isLocal
    ? { command: "npm run dev -- --port 5173", url: baseURL, reuseExistingServer: true, timeout: 60_000 }
    : undefined,
});
