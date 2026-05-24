// /gaps — Telegram bot command (ai-c5).
//
// Surfaces the user's most recent persisted concept_struggles (no
// new graph invocation by default — HITL doesn't make sense in
// chat). If the user has no recent struggles, prompts them to
// open the web app to generate a new report.

import type { CommandContext, Context } from "grammy";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { telegramLinks } from "@/lib/db/schema";
import { listRecentConceptStruggles } from "@/lib/dal/gap";

async function resolveLinkedUserId(chatId: string | number): Promise<string | null> {
  const [row] = await db
    .select({ userId: telegramLinks.userId })
    .from(telegramLinks)
    .where(eq(telegramLinks.telegramChatId, String(chatId)));
  return row?.userId ?? null;
}

/**
 * `/gaps` — show the user's recent concept struggles.
 */
export async function handleGaps(ctx: CommandContext<Context>): Promise<void> {
  const chatId = ctx.chat?.id;
  if (chatId === undefined) return;
  const userId = await resolveLinkedUserId(chatId);
  if (!userId) {
    await ctx.reply("Link your account first.");
    return;
  }
  const struggles = await listRecentConceptStruggles(userId, { limit: 5 });
  if (struggles.length === 0) {
    await ctx.reply(
      "No gap reports yet. Open the app's Gaps page and generate one " +
        "to populate this.",
    );
    return;
  }
  const lines = struggles
    .slice(0, 5)
    .map(
      (s) =>
        `• *${s.concept}* — ${(s.correctRate * 100).toFixed(0)}% over ${s.attempts} attempts\n  ${s.detail.insight}`,
    )
    .join("\n\n");
  await ctx.reply(
    `📊 *Your recent gaps*\n\n${lines}\n\n` +
      `Open the app to generate a new full report.`,
    { parse_mode: "Markdown" },
  );
}
