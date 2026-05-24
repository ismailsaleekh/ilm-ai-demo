// app/api/ai/quiz/route.ts
//
// POST /api/ai/quiz — handles both phases of the quiz orchestration,
// discriminated by `action`:
//
//   { action: "generate", materialId }
//      → runs quizQuestionGraph, persists to quiz_sessions,
//        returns { sessionId, question } (streamed)
//
//   { action: "answer", sessionId, studentAnswerIndex }
//      → loads the persisted question, runs quizAnswerGraph,
//        persists to quiz_answers, returns { grade, explanation }
//        (streamed)
//
// Both phases stream the LangGraph run with `streamMode:
// ["messages", "updates"]`. Both guard `requireAIEnabled()` for
// graceful demo mode.

import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import {
  AIDisabledError,
  demoModeResponse,
  requireAIEnabled,
} from "@/lib/ai/config";
import {
  quizQuestionGraph,
  quizAnswerGraph,
} from "@/lib/ai/graphs/quiz.graph";
import {
  createQuizSession,
  getQuizSession,
  recordQuizAnswer,
} from "@/lib/dal/quiz";

export const runtime = "nodejs";

const GenerateBody = z.object({
  action: z.literal("generate"),
  materialId: z.string().min(1),
});

const AnswerBody = z.object({
  action: z.literal("answer"),
  sessionId: z.string().min(1),
  studentAnswerIndex: z.number().int().min(0).max(3),
});

const Body = z.discriminatedUnion("action", [GenerateBody, AnswerBody]);

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const userId = session.user.id;

  let body: z.infer<typeof Body>;
  try {
    body = Body.parse(await req.json());
  } catch (err) {
    return NextResponse.json(
      { error: "invalid request body", details: String(err) },
      { status: 400 },
    );
  }

  // Demo-mode gate.
  try {
    requireAIEnabled();
  } catch (e) {
    if (e instanceof AIDisabledError) {
      return sseSingleChunk({
        mode: "demo",
        chunk: demoModeResponse(
          body.action === "generate" ? "quiz generator" : "quiz explainer",
        ),
      });
    }
    throw e;
  }

  if (body.action === "generate") {
    return generatePhase(userId, body.materialId);
  }
  return answerPhase(userId, body.sessionId, body.studentAnswerIndex);
}

async function generatePhase(userId: string, materialId: string) {
  const encoder = new TextEncoder();
  let lastQuestion: unknown = null;
  let sessionId: string | null = null;

  const stream = new ReadableStream({
    async start(controller) {
      try {
        for await (const [mode, chunk] of await quizQuestionGraph.stream(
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
              thread_id: `user-${userId}-quiz-generate-${crypto.randomUUID()}`,
            },
            streamMode: ["messages", "updates"] as const,
          },
        )) {
          // Capture the generator's final question for persistence.
          if (mode === "updates") {
            const update = (chunk as Record<string, { question?: unknown }>)
              .generator;
            if (update?.question) {
              lastQuestion = update.question;
            }
          }
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify({ mode, chunk })}\n\n`),
          );
        }

        // After the graph completes, persist the question.
        if (lastQuestion) {
          const saved = await createQuizSession(
            userId,
            materialId,
            lastQuestion as never,
          );
          sessionId = saved.id;
          controller.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({
                mode: "persisted",
                chunk: { sessionId, question: lastQuestion },
              })}\n\n`,
            ),
          );
        }
        controller.enqueue(encoder.encode("event: done\ndata: {}\n\n"));
      } catch (err) {
        controller.enqueue(
          encoder.encode(
            `event: error\ndata: ${JSON.stringify({ error: String(err) })}\n\n`,
          ),
        );
      } finally {
        controller.close();
      }
    },
  });

  return sseResponse(stream);
}

async function answerPhase(
  userId: string,
  sessionId: string,
  studentAnswerIndex: number,
) {
  // Load the question (user-scoped — cross-user returns null).
  const sessionRow = await getQuizSession(userId, sessionId);
  if (!sessionRow) {
    return NextResponse.json(
      { error: "session not found" },
      { status: 404 },
    );
  }

  const encoder = new TextEncoder();
  let lastGrade: unknown = null;
  let lastExplanation: unknown = null;

  const stream = new ReadableStream({
    async start(controller) {
      try {
        for await (const [mode, chunk] of await quizAnswerGraph.stream(
          {
            userId,
            materialId: sessionRow.materialId,
            questionId: sessionRow.id,
            question: sessionRow.question,
            studentAnswerIndex,
            grade: null,
            explanation: null,
            messages: [],
          },
          {
            configurable: {
              thread_id: `user-${userId}-quiz-answer-${sessionId}`,
            },
            streamMode: ["messages", "updates"] as const,
          },
        )) {
          if (mode === "updates") {
            const u = chunk as Record<
              string,
              { grade?: unknown; explanation?: unknown }
            >;
            if (u.grader?.grade) lastGrade = u.grader.grade;
            if (u.explainer?.explanation) {
              lastExplanation = u.explainer.explanation;
            }
          }
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify({ mode, chunk })}\n\n`),
          );
        }

        if (
          lastGrade &&
          lastExplanation &&
          typeof lastGrade === "object" &&
          "isCorrect" in lastGrade
        ) {
          const grade = lastGrade as {
            isCorrect: boolean;
            partialCredit: number;
          };
          await recordQuizAnswer(
            userId,
            sessionId,
            studentAnswerIndex,
            grade.isCorrect,
            grade.partialCredit,
            lastExplanation as never,
          );
        }

        controller.enqueue(encoder.encode("event: done\ndata: {}\n\n"));
      } catch (err) {
        controller.enqueue(
          encoder.encode(
            `event: error\ndata: ${JSON.stringify({ error: String(err) })}\n\n`,
          ),
        );
      } finally {
        controller.close();
      }
    },
  });

  return sseResponse(stream);
}

function sseSingleChunk(payload: unknown): Response {
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    start(c) {
      c.enqueue(enc.encode(`data: ${JSON.stringify(payload)}\n\n`));
      c.enqueue(enc.encode("event: done\ndata: {}\n\n"));
      c.close();
    },
  });
  return sseResponse(stream);
}

function sseResponse(stream: ReadableStream): Response {
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
