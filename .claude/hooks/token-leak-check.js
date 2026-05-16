#!/usr/bin/env node
// PreToolUse hook: block edits that introduce Telegram bot tokens.
// Telegram bot token format: <bot_id>:<35 char base64-ish>
const TOKEN_RE = /\b\d{8,10}:[A-Za-z0-9_-]{35}\b/;

const stdin = await new Response(process.stdin).text();
const { tool_input } = JSON.parse(stdin);

const content = tool_input?.content ?? tool_input?.new_string ?? "";
if (TOKEN_RE.test(content)) {
  // JSON deny path: structured output on STDOUT, exit 0.
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason:
          "Detected something that looks like a Telegram bot token. " +
          "Use process.env.TELEGRAM_BOT_TOKEN instead.",
      },
    }),
  );
  process.exit(0);
}
// allow: no output, exit 0
process.exit(0);
