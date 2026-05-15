#!/usr/bin/env node
// PostToolUse hook — runs after Edit / MultiEdit / Write.
//
// Purpose: keep edited files clean. For each TypeScript/JavaScript file an
// edit touched, run Prettier (format in place) and a TypeScript check.
//
// PostToolUse contract (Claude Code v2.1.x): exit 0 = success. To surface
// non-blocking advice back to the agent we emit `additionalContext` via
// `hookSpecificOutput` on STDOUT and still exit 0 — PostToolUse cannot and
// should not deny (the tool already ran).

const { execFileSync } = require("node:child_process");
const path = require("node:path");

const CHECKABLE = /\.(ts|tsx|js|jsx|mjs|cjs)$/;

async function readStdin() {
  let data = "";
  for await (const chunk of process.stdin) data += chunk;
  return data;
}

function emitContext(message) {
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PostToolUse",
        additionalContext: message,
      },
    }),
  );
}

async function main() {
  let payload;
  try {
    payload = JSON.parse((await readStdin()) || "{}");
  } catch {
    process.exit(0);
  }

  const projectDir = payload.cwd || process.cwd();
  const toolInput = payload.tool_input ?? {};
  const filePath = toolInput.file_path ?? "";

  // Only act on a real, checkable source file.
  if (!filePath || !CHECKABLE.test(filePath)) process.exit(0);

  const notes = [];

  // 1. Format the edited file in place with Prettier.
  try {
    execFileSync("pnpm", ["exec", "prettier", "--write", filePath], {
      cwd: projectDir,
      stdio: "ignore",
    });
  } catch {
    notes.push(`Prettier could not format ${path.basename(filePath)}.`);
  }

  // 2. Project-wide TypeScript check (catches type errors the edit introduced).
  try {
    execFileSync("pnpm", ["exec", "tsc", "--noEmit"], {
      cwd: projectDir,
      stdio: "pipe",
    });
  } catch (err) {
    const out = `${err.stdout ?? ""}${err.stderr ?? ""}`.trim();
    notes.push(
      "TypeScript check failed after this edit:\n" +
        (out.split("\n").slice(0, 20).join("\n") || "(no output)"),
    );
  }

  if (notes.length > 0) {
    emitContext(notes.join("\n\n"));
  }
  process.exit(0);
}

main();
