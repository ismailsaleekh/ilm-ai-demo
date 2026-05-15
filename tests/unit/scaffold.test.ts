import { describe, it, expect } from "vitest";

// C0 sanity test: proves the unit-test layer (Vitest) is wired up so the
// Stop hook's `pnpm test:unit` gate has something to run. Real feature
// tests are added per checkpoint as features are applied.
describe("scaffold", () => {
  it("runs the unit test layer", () => {
    expect(1 + 1).toBe(2);
  });
});
