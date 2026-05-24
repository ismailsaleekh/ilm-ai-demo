// Data Access Layer — quiz (ai-c2).
//
// THE ISOLATION RULE (see lib/dal/users.ts): every function takes a
// `userId` as its first argument, sourced from the Auth.js session.
// Cross-user queries resolve to `null`, which routes translate to 404
// so existence is not leaked.

import { and, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { quizAnswers, quizSessions } from "@/lib/db/schema";
import type {
  QuizQuestion,
  Explanation,
} from "@/lib/ai/schemas/quiz.schemas";

export type QuizSessionView = {
  id: string;
  materialId: string;
  question: QuizQuestion;
  createdAt: Date;
};

export type QuizAnswerView = {
  id: string;
  sessionId: string;
  studentAnswerIndex: number;
  isCorrect: boolean;
  partialCredit: number;
  explanation: Explanation;
  answeredAt: Date;
};

export async function createQuizSession(
  userId: string,
  materialId: string,
  question: QuizQuestion,
): Promise<QuizSessionView> {
  const id = crypto.randomUUID();
  const [row] = await db
    .insert(quizSessions)
    .values({
      id,
      userId,
      materialId,
      question: JSON.stringify(question),
    })
    .returning();
  return {
    id: row.id,
    materialId: row.materialId,
    question,
    createdAt: row.createdAt,
  };
}

export async function getQuizSession(
  userId: string,
  sessionId: string,
): Promise<QuizSessionView | null> {
  if (!userId || !sessionId) return null;
  const [row] = await db
    .select()
    .from(quizSessions)
    .where(and(eq(quizSessions.id, sessionId), eq(quizSessions.userId, userId)));
  if (!row) return null;
  return {
    id: row.id,
    materialId: row.materialId,
    question: JSON.parse(row.question) as QuizQuestion,
    createdAt: row.createdAt,
  };
}

export async function recordQuizAnswer(
  userId: string,
  sessionId: string,
  studentAnswerIndex: number,
  isCorrect: boolean,
  partialCredit: number,
  explanation: Explanation,
): Promise<QuizAnswerView> {
  const id = crypto.randomUUID();
  const [row] = await db
    .insert(quizAnswers)
    .values({
      id,
      sessionId,
      userId,
      studentAnswerIndex,
      isCorrect: isCorrect ? "true" : "false",
      partialCredit,
      explanation: JSON.stringify(explanation),
    })
    .returning();
  return {
    id: row.id,
    sessionId: row.sessionId,
    studentAnswerIndex: row.studentAnswerIndex,
    isCorrect: row.isCorrect === "true",
    partialCredit: row.partialCredit,
    explanation,
    answeredAt: row.answeredAt,
  };
}

export async function listQuizAnswers(
  userId: string,
  options: { limit?: number } = {},
): Promise<QuizAnswerView[]> {
  if (!userId) return [];
  const limit = options.limit ?? 50;
  const rows = await db
    .select()
    .from(quizAnswers)
    .where(eq(quizAnswers.userId, userId))
    .orderBy(desc(quizAnswers.answeredAt))
    .limit(limit);
  return rows.map((row) => ({
    id: row.id,
    sessionId: row.sessionId,
    studentAnswerIndex: row.studentAnswerIndex,
    isCorrect: row.isCorrect === "true",
    partialCredit: row.partialCredit,
    explanation: JSON.parse(row.explanation) as Explanation,
    answeredAt: row.answeredAt,
  }));
}
