// tests/e2e/ai-plan.spec.ts — Playwright E2E for the learning
// plan generator. CI runs under demo mode.

import { test, expect } from "@playwright/test";

test.describe("plan (/plan)", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel(/email/i).fill("demo@ilm-ai.test");
    await page.getByLabel(/password/i).fill("demo-password");
    await page.getByRole("button", { name: /sign in/i }).click();
    await page.waitForURL(/\/library/);
  });

  test("loads with goal/date form", async ({ page }) => {
    await page.goto("/plan");
    await expect(
      page.getByRole("heading", { name: /^Learning plan$/i }),
    ).toBeVisible();
    await expect(page.getByLabel(/your goal/i)).toBeVisible();
    await expect(page.getByLabel(/target date/i)).toBeVisible();
  });

  test("demo banner shows under placeholder key", async ({ page }) => {
    test.skip(!!process.env.ANTHROPIC_API_KEY_LIVE, "live key set");
    await page.goto("/plan");
    await expect(page.getByText(/AI demo mode/i)).toBeVisible();
  });

  test.describe("LIVE", () => {
    test("generates a draft plan and approves it", async ({ page }) => {
      test.skip(
        !process.env.ANTHROPIC_API_KEY_LIVE,
        "ANTHROPIC_API_KEY_LIVE not set",
      );
      await page.goto("/plan");
      await page.getByLabel(/your goal/i).fill("Test goal for E2E");
      await page.getByLabel(/target date/i).fill("2026-08-01");
      await page.getByRole("button", { name: /Generate plan/i }).click();

      const draft = page.getByTestId("plan-draft");
      await expect(draft).toBeVisible({ timeout: 60_000 });

      await page.getByTestId("plan-approve").click();
      // After approval, page reloads — confirm the plan now shows as approved.
      await page.waitForLoadState("networkidle");
      await expect(page.getByText(/approved/i)).toBeVisible();
    });
  });
});
