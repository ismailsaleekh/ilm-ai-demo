#!/usr/bin/env node
// PreToolUse hook — runs before Edit / MultiEdit / Write.
//
// Purpose: require an explicit human-approval marker before any edit to a
// sensitive file (secrets, DB schema, migrations, webhook routes).
//
// Deny contract (Claude Code v2.1.x, verified): emit a `hookSpecificOutput`
// object with `permissionDecision: "deny"` on STDOUT and exit 0. On exit 0
// Claude Code parses stdout for JSON; an exit-2 path would make stdout be
// ignored entirely — so we never mix the two.

const SENSITIVE = [
  /(^|\/)\.env(\..+)?$/, // .env, .env.local, .env.production ...
  /(^|\/)lib\/db\/schema\.ts$/, // Drizzle schema
  /(^|\/)lib\/db\/migrations\//, // generated migrations
  /(^|\/)app\/api\/.+\/webhook\/route\.ts$/, // webhook receivers
];

// An edit is approved if the incoming content carries an explicit marker,
// e.g.  // human-approved: 2026-05-16
const APPROVAL_RE = /\/\/\s*human-approved:/;

async function readStdin() {
  let data = "";
  for await (const chunk of process.stdin) data += chunk;
  return data;
}

function deny(reason) {
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: reason,
      },
    }),
  );
  process.exit(0);
}

async function main() {
  let payload;
  try {
    payload = JSON.parse((await readStdin()) || "{}");
  } catch {
    // Malformed input — fail open so we never block on a parsing glitch.
    process.exit(0);
  }

  const toolInput = payload.tool_input ?? {};
  const filePath = toolInput.file_path ?? "";

  const isSensitive = SENSITIVE.some((re) => re.test(filePath));
  if (!isSensitive) process.exit(0);

  // Gather every piece of content this tool call would write.
  const candidates = [
    toolInput.content,
    toolInput.new_string,
    ...(Array.isArray(toolInput.edits)
      ? toolInput.edits.map((e) => e && e.new_string)
      : []),
  ].filter((v) => typeof v === "string");
  const combined = candidates.join("\n");

  if (!APPROVAL_RE.test(combined)) {
    deny(
      `${filePath} is a protected file (secrets / DB schema / migration / webhook route). ` +
        `Add a "// human-approved: <date>" marker confirming a human reviewed this change, then retry.`,
    );
  }

  // Sensitive file, but an approval marker is present — allow.
  process.exit(0);
}

main();
