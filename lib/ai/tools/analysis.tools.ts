// LangChain tools for reading the user's quiz / answer history.
// Used by the gap-detection graph's orchestrator and workers.

import { tool } from "langchain";
import { z } from "zod";
import { listQuizAnswers, getQuizSession } from "@/lib/dal/quiz";

/**
 * Tool factory: read_quiz_history.
 *
 * Reads up to `limit` of the user's most recent quiz answers along
 * with the question metadata (concept, citation). Returns JSON.
 */
export function readQuizHistoryTool(userId: string) {
  return tool(
    async ({ limit }: { limit: number }) => {
      const answers = await listQuizAnswers(userId, { limit });
      const enriched = await Promise.all(
        answers.map(async (a) => {
          const sess = await getQuizSession(userId, a.sessionId);
          return {
            sessionId: a.sessionId,
            answeredAt: a.answeredAt.toISOString(),
            isCorrect: a.isCorrect,
            studentAnswerIndex: a.studentAnswerIndex,
            partialCredit: a.partialCredit,
            question: sess?.question.question ?? null,
            choices: sess?.question.choices ?? null,
            correctIndex: sess?.question.correctIndex ?? null,
            concept: sess?.question.concept ?? null,
            citation: sess?.question.citation ?? null,
          };
        }),
      );
      return JSON.stringify(enriched, null, 2);
    },
    {
      name: "read_quiz_history",
      description:
        "Read the user's recent quiz answers (default 30) with " +
        "their question, concept label, citation, and whether they " +
        "got it right. Returns a JSON array, most recent first.",
      schema: z.object({
        limit: z
          .number()
          .int()
          .min(1)
          .max(100)
          .default(30)
          .describe("How many recent answers to fetch. Max 100."),
      }),
    },
  );
}
