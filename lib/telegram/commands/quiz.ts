// /quiz <materialId> — Telegram bot command (ai-c5).
//
// Invokes the same `quizQuestionGraph` the web UI uses. Returns
// a formatted quiz question; subsequent `/answer <N>` invokes
// `quizAnswerGraph` and returns the explanation.
//
// userId is resolved from the LINKED Telegram chat id — NEVER
// trusted from the message. Unlinked chats get a polite "link
// your account first" reply.

import type { CommandContext, Context } from "grammy";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { telegramLinks } from "@/lib/db/schema";
import { AI_ENABLED } from "@/lib/ai/config";
import {
  quizQuestionGraph,
  quizAnswerGraph,
} from "@/lib/ai/graphs/quiz.graph";
import { createQuizSession, getQuizSession, recordQuizAnswer } from "@/lib/dal/quiz";

async function resolveLinkedUserId(chatId: string | number): Promise<string | null> {
  const [row] = await db
    .select({ userId: telegramLinks.userId })
    .from(telegramLinks)
    .where(eq(telegramLinks.telegramChatId, String(chatId)));
  return row?.userId ?? null;
}

/**
 * `/quiz <materialId>` — generate a quiz question.
 */
export async function handleQuiz(ctx: CommandContext<Context>): Promise<void> {
  const chatId = ctx.chat?.id;
  if (chatId === undefined) return;

  const userId = await resolveLinkedUserId(chatId);
  if (!userId) {
    await ctx.reply(
      "Link your account first. Open the app, generate a link code, " +
        "and send it back as /start <code>.",
    );
    return;
  }

  if (!AI_ENABLED) {
    await ctx.reply(
      "Quiz is in demo mode on this server. Ask the operator to set " +
        "ANTHROPIC_API_KEY to enable live quizzes.",
    );
    return;
  }

  const materialId = (ctx.match ?? "").trim();
  if (!materialId) {
    await ctx.reply(
      "Usage: /quiz <materialId>. Open the app's Library to find a " +
        "material id, then send it here.",
    );
    return;
  }

  try {
    const result = await quizQuestionGraph.invoke(
      {
        userId,
        materialId,
        questionId: null,
        question: null,
        studentAnswerIndex: null,
        grade: null,
        explanation: null,
        messages: [],
      },
      {
        configurable: {
          thread_id: `user-${userId}-quiz-tg-${Date.now()}`,
        },
      },
    );

    const q = result.question;
    if (!q) {
      await ctx.reply(
        "I couldn't generate a question for that material — it may not " +
          "exist or may not have extracted text yet. Try a different material.",
      );
      return;
    }

    // Persist the question (so /answer can resume).
    const saved = await createQuizSession(userId, materialId, q);

    const choices = q.choices
      .map((c, i) => `${String.fromCharCode(65 + i)}. ${c}`)
      .join("\n");
    await ctx.reply(
      `📚 *${q.concept}*\n\n${q.question}\n\n${choices}\n\n` +
        `Reply with: /answer ${saved.id} <A|B|C|D>`,
      { parse_mode: "Markdown" },
    );
  } catch (err) {
    console.error("[telegram/quiz] graph invocation failed", err);
    await ctx.reply("Something went wrong — try again in a moment.");
  }
}

/**
 * `/answer <sessionId> <A|B|C|D>` — grade an answer.
 */
export async function handleAnswer(
  ctx: CommandContext<Context>,
): Promise<void> {
  const chatId = ctx.chat?.id;
  if (chatId === undefined) return;
  const userId = await resolveLinkedUserId(chatId);
  if (!userId) {
    await ctx.reply("Link your account first.");
    return;
  }
  if (!AI_ENABLED) {
    await ctx.reply("Answer grading is in demo mode on this server.");
    return;
  }

  const args = (ctx.match ?? "").trim().split(/\s+/);
  if (args.length !== 2) {
    await ctx.reply("Usage: /answer <sessionId> <A|B|C|D>");
    return;
  }
  const [sessionId, letterRaw] = args;
  const letter = letterRaw.toUpperCase();
  const idx = "ABCD".indexOf(letter);
  if (idx === -1) {
    await ctx.reply("Answer must be A, B, C, or D.");
    return;
  }

  const sess = await getQuizSession(userId, sessionId);
  if (!sess) {
    await ctx.reply("Session not found. Start a new quiz with /quiz <materialId>.");
    return;
  }

  try {
    const result = await quizAnswerGraph.invoke(
      {
        userId,
        materialId: sess.materialId,
        questionId: sess.id,
        question: sess.question,
        studentAnswerIndex: idx,
        grade: null,
        explanation: null,
        messages: [],
      },
      {
        configurable: { thread_id: `user-${userId}-quiz-tg-ans-${sessionId}` },
      },
    );

    if (result.grade && result.explanation) {
      await recordQuizAnswer(
        userId,
        sessionId,
        idx,
        result.grade.isCorrect,
        result.grade.partialCredit,
        result.explanation,
      );

      const verdict = result.grade.isCorrect ? "✅ Correct!" : "❌ Not quite.";
      const ex = result.explanation;
      await ctx.reply(
        `${verdict}\n\n*Why correct:* ${ex.whyCorrect}\n\n` +
          `*Review:* ${ex.reviewSuggestion}`,
        { parse_mode: "Markdown" },
      );
    } else {
      await ctx.reply("Something went wrong grading that answer.");
    }
  } catch (err) {
    console.error("[telegram/answer] graph invocation failed", err);
    await ctx.reply("Something went wrong — try again in a moment.");
  }
}
