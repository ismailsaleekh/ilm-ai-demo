// tests/e2e/ai-quiz.spec.ts — Playwright end-to-end for the
// quiz feature. CI runs against the placeholder API key (demo
// mode); live runs require ANTHROPIC_API_KEY_LIVE.

import { test, expect } from "@playwright/test";

test.describe("quiz (/quiz)", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel(/email/i).fill("demo@ilm-ai.test");
    await page.getByLabel(/password/i).fill("demo-password");
    await page.getByRole("button", { name: /sign in/i }).click();
    await page.waitForURL(/\/library/);
  });

  test("/quiz loads with the material picker and start button", async ({
    page,
  }) => {
    await page.goto("/quiz");
    await expect(page.getByRole("heading", { name: /^Quiz$/i })).toBeVisible();
    await expect(page.getByLabel(/^material$/i)).toBeVisible();
    await expect(page.getByRole("button", { name: /Start quiz/i })).toBeVisible();
  });

  test("renders the AI demo-mode banner under a placeholder key", async ({
    page,
  }) => {
    test.skip(!!process.env.ANTHROPIC_API_KEY_LIVE, "live key set");
    await page.goto("/quiz");
    await expect(page.getByText(/AI demo mode/i)).toBeVisible();
  });

  test("clicking Start quiz under demo mode shows the demo banner", async ({
    page,
  }) => {
    test.skip(!!process.env.ANTHROPIC_API_KEY_LIVE, "live key set");
    await page.goto("/quiz");
    const count = await page.getByLabel(/^material$/i).locator("option").count();
    test.skip(count === 0, "no materials seeded");
    await page.getByRole("button", { name: /Start quiz/i }).click();
    await expect(page.getByText(/demo response/i)).toBeVisible({
      timeout: 10_000,
    });
  });

  test.describe("LIVE", () => {
    test("end-to-end: generates a question, picks an answer, shows explanation", async ({
      page,
    }) => {
      test.skip(
        !process.env.ANTHROPIC_API_KEY_LIVE,
        "ANTHROPIC_API_KEY_LIVE not set",
      );
      await page.goto("/quiz");
      const count = await page.getByLabel(/^material$/i).locator("option").count();
      test.skip(count === 0, "no materials seeded");

      await page.getByRole("button", { name: /Start quiz/i }).click();

      const question = page.getByTestId("quiz-question");
      await expect(question).toBeVisible({ timeout: 30_000 });

      // Pick the first choice (whichever it is — the test asserts
      // shape, not pedagogical correctness).
      await question.locator("button").first().click();

      await expect(page.getByTestId("quiz-explanation")).toBeVisible({
        timeout: 30_000,
      });
    });
  });
});
