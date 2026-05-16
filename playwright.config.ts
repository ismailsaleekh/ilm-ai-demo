import { defineConfig, devices } from "@playwright/test";

// Playwright e2e configuration.
//
// The server URL is env-overridable (`E2E_BASE_URL` / `E2E_PORT`) so the
// suite can run against a throwaway server on a non-3000 port without
// disturbing a live demo on :3000. With no override it defaults to :3000 and
// starts its own dev server, which is the normal local workflow.

const PORT = process.env.E2E_PORT ?? "3000";
const BASE_URL = process.env.E2E_BASE_URL ?? `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: "html",
  use: {
    baseURL: BASE_URL,
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  // Mobile-first responsiveness (project-spec §2) is covered by dedicated
  // specs that opt into a phone viewport with `test.use({...devices["Pixel
  // 7"]})` — see `home.spec.ts` and `responsive.spec.ts`. This keeps the
  // DB-heavy upload tests from running twice while still pinning the
  // small-screen layout.
  // When E2E_BASE_URL is set the server is managed externally (a throwaway
  // worktree server) — Playwright must NOT spawn its own.
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: `pnpm dev --port ${PORT}`,
        url: BASE_URL,
        reuseExistingServer: !process.env.CI,
      },
});
