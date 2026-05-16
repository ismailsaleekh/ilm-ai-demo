// human-approved: 2026-05-02
//
// POST /api/telegram/webhook — the Telegram bot webhook receiver.
//
// This is a protected path in .claude/hooks/guard-sensitive.js — edits require
// a "// human-approved:" marker — because pointing Telegram at it (the
// `setWebhook` call) is a deliberate, human-gated operation.
//
// The security posture, audited by `telegram-security-reviewer` and
// `webhook-security-reviewer`:
//   - SECRET-TOKEN CHECK: Telegram echoes a secret token (set when `setWebhook`
//     was called) in the `X-Telegram-Bot-Api-Secret-Token` header on every
//     update. The route verifies it against `TELEGRAM_WEBHOOK_SECRET` before
//     doing anything else — an update with a missing or wrong token gets a 401
//     and is never processed. This is what stops a stranger POSTing fake
//     updates straight at this public URL.
//   - The bot token is NEVER in this file — it lives in `lib/telegram/bot.ts`,
//     read from `process.env.TELEGRAM_BOT_TOKEN`.
//   - grammY's `webhookCallback` consumes the raw update; the route does not
//     hand-parse it. The bot runs as a WEBHOOK only — no long-polling.

import { webhookCallback } from "grammy";
import { bot, ensureBotInitialized } from "@/lib/telegram/bot";

// grammY's `std/http` adapter takes a `Request` and returns a `Response` —
// exactly the App Router route-handler shape.
const handleUpdate = webhookCallback(bot, "std/http", {
  secretToken: process.env.TELEGRAM_WEBHOOK_SECRET,
});

export async function POST(req: Request): Promise<Response> {
  // Defence in depth: reject before touching the body if the secret token is
  // absent. (webhookCallback also enforces `secretToken`, but an explicit
  // 401 here keeps the contract obvious and testable.)
  const provided = req.headers.get("x-telegram-bot-api-secret-token");
  const expected = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!expected || provided !== expected) {
    return new Response("unauthorized", { status: 401 });
  }

  await ensureBotInitialized();

  try {
    return await handleUpdate(req);
  } catch (err) {
    // A handler failure is logged and answered 200 — Telegram retries non-2xx
    // responses, and a retry storm against a permanently-failing update helps
    // no one. The error is captured here, not surfaced to Telegram.
    console.error("[telegram] update handling failed", err);
    return new Response("ok", { status: 200 });
  }
}
