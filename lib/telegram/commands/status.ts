// /status — report the linked user's current streak and learning goal.
//
// The chat id comes from a Telegram-VERIFIED update, so the lookup
// (`getStatusForChat`) is scoped to exactly the one linked user — it cannot
// surface another user's streak or goal. An unlinked chat gets a generic
// "not linked" reply that explains how to link.

import type { CommandContext, Context } from "grammy";
import { getStatusForChat } from "@/lib/dal/telegram";

/** Handle `/status` for a Telegram chat. */
export async function handleStatus(
  ctx: CommandContext<Context>,
): Promise<void> {
  const chatId = ctx.chat?.id;
  if (chatId === undefined) return;

  const status = await getStatusForChat(String(chatId));

  // Not linked — explain linkage; reveal nothing about any account.
  if (!status) {
    await ctx.reply(
      "This chat is not linked to an Ilm AI account yet. Open the app, " +
        "generate a link code, and send it here as /start <code>.",
    );
    return;
  }

  const streak =
    status.streakCount === 1 ? "1 day" : `${status.streakCount} days`;
  const goal = status.learningGoal
    ? status.learningGoal
    : "no learning goal set yet";

  await ctx.reply(
    `Your current streak: ${streak}.\nYour learning goal: ${goal}.`,
  );
}
