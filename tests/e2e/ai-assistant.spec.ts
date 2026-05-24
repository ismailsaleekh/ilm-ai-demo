// tests/e2e/ai-assistant.spec.ts — Playwright E2E for the
// front-door router. CI runs under demo mode; live runs require
// ANTHROPIC_API_KEY_LIVE.

import { test, expect } from "@playwright/test";

test.describe("assistant (/assistant)", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel(/email/i).fill("demo@ilm-ai.test");
    await page.getByLabel(/password/i).fill("demo-password");
    await page.getByRole("button", { name: /sign in/i }).click();
    await page.waitForURL(/\/library/);
  });

  test("loads with the message form", async ({ page }) => {
    await page.goto("/assistant");
    await expect(
      page.getByRole("heading", { name: /^Assistant$/i }),
    ).toBeVisible();
    await expect(page.getByLabel(/your message/i)).toBeVisible();
  });

  test("demo-mode banner appears under placeholder key", async ({ page }) => {
    test.skip(!!process.env.ANTHROPIC_API_KEY_LIVE, "live key set");
    await page.goto("/assistant");
    await expect(page.getByText(/AI demo mode/i)).toBeVisible();
  });

  test.describe("LIVE", () => {
    test("classifies a clear quiz request → /quiz redirect hint", async ({
      page,
    }) => {
      test.skip(
        !process.env.ANTHROPIC_API_KEY_LIVE,
        "ANTHROPIC_API_KEY_LIVE not set",
      );
      await page.goto("/assistant");
      await page.getByLabel(/your message/i).fill("Quiz me on chapter 3");
      await page.getByRole("button", { name: /Send/i }).click();

      const decision = page.getByTestId("assistant-decision");
      await expect(decision).toBeVisible({ timeout: 30_000 });
      await expect(decision).toContainText(/quiz/i);
      await expect(page.getByRole("link", { name: /\/quiz/i })).toBeVisible();
    });

    test("classifies ambiguous input → clarification", async ({ page }) => {
      test.skip(
        !process.env.ANTHROPIC_API_KEY_LIVE,
        "ANTHROPIC_API_KEY_LIVE not set",
      );
      await page.goto("/assistant");
      await page.getByLabel(/your message/i).fill("hi");
      await page.getByRole("button", { name: /Send/i }).click();

      const decision = page.getByTestId("assistant-decision");
      await expect(decision).toBeVisible({ timeout: 30_000 });
      await expect(decision).toContainText(/unclear/i);
    });
  });
});
