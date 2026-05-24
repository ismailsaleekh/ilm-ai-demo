#!/usr/bin/env node
// PreToolUse hook (.claude/hooks/budget-guard.js) — Session 2 ai-c5.
//
// Rejects any Edit/Write that adds a call to
// createModel("reasoning") (i.e., Claude Opus 4.7 — $5 input,
// $25 output per million tokens) without an accompanying
//
//   // budget-guard: <max-tokens-or-rationale>
//
// comment within 3 lines.
//
// Why: every Opus call is a cost decision. A diff that quietly
// adds an Opus call site is exactly the cost-explosion failure
// mode the field warns about (Anthropic's own multi-agent research
// system found 80% of performance variance is just token spend —
// you can spend yourself into bankruptcy without realising).
//
// Mechanical verification. 100% compliance — not 70-90%.
//
// Inspired by S1's guard-sensitive.js and token-leak-check.js —
// same shape, same JSON-deny pattern.

const stdin = await new Response(process.stdin).text();
let payload;
try {
  payload = JSON.parse(stdin);
} catch {
  // Malformed input — let it through; the agent will probably
  // surface a clearer error elsewhere.
  process.exit(0);
}

const toolInput = payload?.tool_input ?? {};
const content =
  typeof toolInput?.content === "string"
    ? toolInput.content
    : typeof toolInput?.new_string === "string"
      ? toolInput.new_string
      : "";

if (!content) process.exit(0);

const REASONING_RE = /createModel\s*\(\s*["']reasoning["']/g;
const BUDGET_GUARD_RE = /\/\/\s*budget-guard:/i;

// Find every line index that introduces a reasoning call.
const lines = content.split("\n");
const offenders = [];
for (let i = 0; i < lines.length; i++) {
  if (REASONING_RE.test(lines[i])) {
    // Reset the regex's lastIndex.
    REASONING_RE.lastIndex = 0;
    // Check the 3 lines above + the line itself + 3 lines below.
    const window = lines.slice(Math.max(0, i - 3), i + 4).join("\n");
    if (!BUDGET_GUARD_RE.test(window)) {
      offenders.push(i + 1); // 1-indexed line numbers
    }
  }
}

if (offenders.length > 0) {
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason:
          `budget-guard: new createModel("reasoning") call(s) at line(s) ` +
          `${offenders.join(", ")} require an accompanying ` +
          `'// budget-guard: <max-tokens>' comment within 3 lines. ` +
          `Opus calls are $5/$25 per MTok — every one is a cost decision. ` +
          `Add the comment OR switch the call to createModel("generation").`,
      },
    }),
  );
  process.exit(0);
}

// allow
process.exit(0);
