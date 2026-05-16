import { test, expect } from "@playwright/test";

// End-to-end checks for the public landing page (`/`).
//
// The landing page is the front door: defect C-1 was that it used to be a
// dead-end scaffold with zero links. These tests pin the fix — the page must
// always render the title AND the two primary calls to action. The
// small-viewport (mobile-first) variant lives in `responsive.spec.ts`.
//
// Each test pauses 3s after major actions so a human watching `--headed` can
// see the rendered state.

test("home page renders the project title", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Ilm AI — Session Demo Edition" }),
  ).toBeVisible();
  await page.waitForTimeout(3000);
});

test("home page links to sign up and log in", async ({ page }) => {
  await page.goto("/");

  // The landing page must be navigable by clicking — both auth entry points
  // are present as links (defect L-4: the old test only checked the title and
  // would keep passing on a dead-end page).
  const signUp = page.getByRole("link", { name: "Sign up" });
  const logIn = page.getByRole("link", { name: "Log in" });
  await expect(signUp).toBeVisible();
  await expect(logIn).toBeVisible();
  await expect(signUp).toHaveAttribute("href", "/signup");
  await expect(logIn).toHaveAttribute("href", "/login");
  await page.waitForTimeout(3000);

  // Clicking through actually reaches the signup page.
  await signUp.click();
  await page.waitForURL(/\/signup(\?|$)/);
  await expect(
    page.getByRole("heading", { name: "Create account" }),
  ).toBeVisible();
  await page.waitForTimeout(3000);
});
