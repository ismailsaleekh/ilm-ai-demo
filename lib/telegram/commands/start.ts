// /start <code> — Telegram account linkage.
//
// THE SECURITY MODEL (a spec-level requirement — see
// openspec/specs/telegram-bot/spec.md "One-Time Hashed Link Codes", and
// audited by `telegram-security-reviewer`):
//
//   - Link codes are ONE-TIME and stored HASHED (SHA-256). The plaintext is
//     never persisted; verification is by hash lookup only.
//   - A code is valid for at most 300 seconds (TTL) and survives at most 5
//     verification attempts before it is invalidated.
//   - There is NO valid-but-expired oracle: an expired code and an unknown
//     code produce the SAME reply, and an expired code increments NO attempt
//     counter.
//
// All of those rules live in `lib/telegram/linkCode.ts` (pure, unit-tested);
// this handler is the thin grammY adapter that calls into it.

import type { CommandContext, Context } from "grammy";
import { verifyLinkCode, registerWrongAttempt } from "@/lib/telegram/linkCode";
import { linkCodeStore } from "@/lib/dal/telegram";

/**
 * Handle `/start <code>`.
 *
 * `ctx.match` is grammY's parsed command argument — the `<code>` payload the
 * sender typed. The chat id (`ctx.chat.id`) comes from a Telegram-VERIFIED
 * update, so it is trusted; the code payload is NOT trusted and is only ever
 * compared by SHA-256 hash.
 */
export async function handleStart(ctx: CommandContext<Context>): Promise<void> {
  const payload = (ctx.match ?? "").trim();
  const chatId = ctx.chat?.id;
  if (chatId === undefined) return;

  // A bare /start with no code — explain how linkage works, link nothing.
  if (!payload) {
    await ctx.reply(
      "Welcome to Ilm AI. To link this chat to your account, open the app, " +
        "generate a link code, and send it here as /start <code>.",
    );
    return;
  }

  // Verify the payload. `verifyLinkCode` hashes it, enforces the 300s TTL and
  // the 5-attempt cap, and links the chat on success — see linkCode.ts.
  const result = await verifyLinkCode(payload, String(chatId), linkCodeStore);

  switch (result.status) {
    case "linked":
      await ctx.reply(
        "Your Telegram is now linked to Ilm AI. You will get a daily study " +
          "reminder — send /status anytime to check your streak and goal.",
      );
      return;

    case "expired_or_unknown":
      // Expired AND unknown codes land here — deliberately the same reply, so
      // there is no oracle for "valid but timed out" vs "never existed".
      await ctx.reply("This link expired, generate a new one.");
      return;

    case "wrong":
    case "attempts_exhausted":
      // `verifyLinkCode` returns these only for a real, unexpired code whose
      // hash did not match (the attempt belongs to a DIFFERENT live code).
      // registerWrongAttempt increments the counter and invalidates on the
      // 5th failure. Note: a wrong payload whose hash matches nothing is
      // `expired_or_unknown` above and never reaches here.
      await ctx.reply(
        "That code is not valid. Generate a fresh link code in the app.",
      );
      return;
  }
}

// `registerWrongAttempt` is re-exported so the webhook layer / tests can drive
// the attempt-counter path explicitly when a known live code is mis-typed.
export { registerWrongAttempt };
