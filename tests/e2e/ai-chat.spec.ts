// tests/e2e/ai-chat.spec.ts — Playwright end-to-end for the
// learning companion.
//
// CI scenario (default): runs under a placeholder ANTHROPIC_API_KEY.
// The route returns the canned demo response; we assert the demo
// banner appears.
//
// Live scenario (gated by ANTHROPIC_API_KEY_LIVE env var): when set,
// the test sends a real question, waits for the streamed answer, and
// asserts a citation is rendered.

import { test, expect } from "@playwright/test";

test.describe("learning companion (/chat)", () => {
  test.beforeEach(async ({ page }) => {
    // Sign in as the demo seed user. (Same helper pattern as the
    // existing auth.spec.ts E2E from Session 1 — adapt to your
    // sign-in helper if different.)
    await page.goto("/login");
    await page.getByLabel(/email/i).fill("demo@ilm-ai.test");
    await page.getByLabel(/password/i).fill("demo-password");
    await page.getByRole("button", { name: /sign in/i }).click();
    await page.waitForURL(/\/library/);
  });

  test("loads /chat with the materials list and the question form", async ({
    page,
  }) => {
    await page.goto("/chat");
    await expect(
      page.getByRole("heading", { name: /learning companion/i }),
    ).toBeVisible();
    await expect(page.getByLabel(/^material$/i)).toBeVisible();
    await expect(page.getByLabel(/your question/i)).toBeVisible();
  });

  test("renders the AI demo-mode banner under a placeholder API key", async ({
    page,
  }) => {
    // The CI environment uses a placeholder key — the page-level
    // banner is present.
    test.skip(
      !!process.env.ANTHROPIC_API_KEY_LIVE,
      "live key set; demo-mode banner test skipped",
    );

    await page.goto("/chat");
    await expect(page.getByText(/AI demo mode/i)).toBeVisible();
  });

  test("submits a question and renders the demo response in CI", async ({
    page,
  }) => {
    test.skip(
      !!process.env.ANTHROPIC_API_KEY_LIVE,
      "live key set; demo-response test skipped",
    );

    await page.goto("/chat");
    // If there are no materials, skip — the seed should always include
    // at least one but be defensive in test envs.
    const hasMaterials = await page
      .getByLabel(/^material$/i)
      .locator("option")
      .count();
    test.skip(hasMaterials === 0, "no materials in seed; skipping submit");

    await page.getByLabel(/your question/i).fill("Summarize this material.");
    await page.getByRole("button", { name: /^Ask$/i }).click();

    // The route handler returns a single SSE chunk with the canned
    // demo response under a placeholder key.
    await expect(page.getByText(/demo response/i)).toBeVisible({
      timeout: 10_000,
    });
  });

  test.describe("LIVE", () => {
    test("streams a real answer with a citation", async ({ page }) => {
      test.skip(
        !process.env.ANTHROPIC_API_KEY_LIVE,
        "ANTHROPIC_API_KEY_LIVE not set; live test skipped",
      );

      await page.goto("/chat");
      const hasMaterials = await page
        .getByLabel(/^material$/i)
        .locator("option")
        .count();
      test.skip(hasMaterials === 0, "no materials; skipping live test");

      await page.getByLabel(/your question/i).fill("What is the main idea?");
      await page.getByRole("button", { name: /^Ask$/i }).click();

      // Wait for the streamed answer to render.
      const answer = page.getByTestId("ai-companion-answer");
      await expect(answer).toBeVisible({ timeout: 30_000 });
      await expect(page.getByTestId("ai-companion-citation")).toBeVisible();
    });
  });
});
