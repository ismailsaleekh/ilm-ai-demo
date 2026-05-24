// tests/unit/budget-guard-hook.test.ts
//
// Exercises the .claude/hooks/budget-guard.js PreToolUse hook by
// piping JSON stdin and checking the structured stdout payload.

import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { join } from "node:path";

const HOOK = join(process.cwd(), ".claude/hooks/budget-guard.js");

function run(content: string): { stdout: string; status: number } {
  const r = spawnSync("node", [HOOK], {
    input: JSON.stringify({ tool_input: { content } }),
    encoding: "utf8",
  });
  return { stdout: r.stdout ?? "", status: r.status ?? -1 };
}

describe("budget-guard hook", () => {
  it("allows content with no reasoning call", () => {
    const { stdout, status } = run(`
      const m = createModel("generation");
      const m2 = createModel("routing");
    `);
    expect(status).toBe(0);
    expect(stdout.trim()).toBe("");
  });

  it("DENIES a new reasoning call without a budget-guard comment", () => {
    const { stdout, status } = run(`
      const m = createModel("reasoning");
      // some other code
    `);
    expect(status).toBe(0);
    const payload = JSON.parse(stdout);
    expect(payload.hookSpecificOutput.permissionDecision).toBe("deny");
    expect(payload.hookSpecificOutput.permissionDecisionReason).toContain(
      "budget-guard",
    );
  });

  it("ALLOWS a reasoning call with an inline budget-guard comment", () => {
    const { stdout, status } = run(`
      // budget-guard: 4000
      const m = createModel("reasoning");
    `);
    expect(status).toBe(0);
    expect(stdout.trim()).toBe("");
  });

  it("ALLOWS when the comment is 3 lines after the call", () => {
    const { stdout, status } = run(`
      const m = createModel("reasoning");
      doSomething();
      doSomethingElse();
      // budget-guard: 4000
    `);
    expect(status).toBe(0);
    expect(stdout.trim()).toBe("");
  });

  it("DENIES when the comment is too far away (> 3 lines)", () => {
    const { stdout } = run(`
      const m = createModel("reasoning");
      lineOne();
      lineTwo();
      lineThree();
      lineFour();
      // budget-guard: 4000
    `);
    const payload = JSON.parse(stdout);
    expect(payload.hookSpecificOutput.permissionDecision).toBe("deny");
  });
});
