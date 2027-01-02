import { defineConfig } from "@playwright/test";

/**
 * Tests in a real browser, against the real backend and Supabase project. They create
 * temporary accounts and delete them afterwards (see e2e/accounts.ts).
 *
 * Both servers are started if they are not running yet. The tests use the Chrome that is
 * already installed. For another browser, set PLAYWRIGHT_CHANNEL, for example to "msedge".
 */
const python = process.platform === "win32" ? ".venv\\Scripts\\python" : ".venv/bin/python";

const sizes = {
  phone: { width: 360, height: 740 },
  tablet: { width: 820, height: 1180 },
  desktop: { width: 1366, height: 800 },
};

export default defineConfig({
  testDir: "e2e",
  outputDir: "test-results",
  workers: 2,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:3000",
    channel: process.env.PLAYWRIGHT_CHANNEL ?? "chrome",
    actionTimeout: 15_000,
    screenshot: "only-on-failure",
    trace: "off", // a trace would hold sign-in tokens
  },
  projects: Object.entries(sizes).map(([name, viewport]) => ({
    name,
    use: { viewport, hasTouch: name !== "desktop" },
  })),
  webServer: [
    {
      command: `${python} -m uvicorn app.main:app --port 8000`,
      cwd: "../backend",
      url: "http://127.0.0.1:8000/health",
      reuseExistingServer: true,
    },
    { command: "npm run dev", url: "http://localhost:3000/login", reuseExistingServer: true, timeout: 120_000 },
  ],
});
