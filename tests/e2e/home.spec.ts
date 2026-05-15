import { test, expect } from "@playwright/test";

// C0 smoke test for the home page. Real end-to-end flows are added per
// checkpoint as features ship.
test("home page renders the project title", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Ilm AI — Session Demo Edition" }),
  ).toBeVisible();
});
