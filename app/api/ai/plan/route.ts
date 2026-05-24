// app/api/ai/plan/route.ts
//
// POST /api/ai/plan — generates and persists a learning plan.
//
// The handler runs `planGraph` with the user's goal + target date,
// streams `updates` and `messages` chunks to the UI (so the parallel
// worker progress is visible), and on completion persists the plan
// to `learning_plans` with approvedAt = null (pendingApproval = true).
//
// PATCH (action="approve") — flips approvedAt on a plan.

import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import {
  AIDisabledError,
  demoModeResponse,
  requireAIEnabled,
} from "@/lib/ai/config";
import { planGraph } from "@/lib/ai/graphs/plan.graph";
import { createLearningPlan, approveLearningPlan } from "@/lib/dal/plan";

export const runtime = "nodejs";

const GenerateBody = z.object({
  action: z.literal("generate"),
  goal: z.string().min(3).max(2000),
  targetDate: z.string().min(8).max(32),
});

const ApproveBody = z.object({
  action: z.literal("approve"),
  planId: z.string().min(1),
});

const Body = z.discriminatedUnion("action", [GenerateBody, ApproveBody]);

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

  if (body.action === "approve") {
    const approved = await approveLearningPlan(userId, body.planId);
    if (!approved) {
      return NextResponse.json({ error: "plan not found" }, { status: 404 });
    }
    return NextResponse.json({ ok: true, approvedAt: approved.approvedAt });
  }

  // generate flow
  const enc = new TextEncoder();
  try {
    requireAIEnabled();
  } catch (e) {
    if (e instanceof AIDisabledError) {
      return sseSingleChunk(enc, {
        mode: "demo",
        chunk: demoModeResponse("learning plan generator"),
      });
    }
    throw e;
  }

  let finalPlan: unknown = null;
  const seenWorkers = new Set<string>();

  const stream = new ReadableStream({
    async start(controller) {
      try {
        for await (const [mode, chunk] of await planGraph.stream(
          {
            userId,
            goal: body.goal,
            targetDate: body.targetDate,
            scaffold: null,
            topicPlans: [],
            currentTopic: null,
            plan: null,
            messages: [],
          },
          {
            configurable: {
              thread_id: `user-${userId}-plan-${crypto.randomUUID()}`,
            },
            streamMode: ["messages", "updates"] as const,
          },
        )) {
          if (mode === "updates") {
            const u = chunk as Record<
              string,
              { plan?: unknown; topicPlans?: unknown }
            >;
            if (u.synthesizer?.plan) finalPlan = u.synthesizer.plan;
            // Each parallel topicWorker emits an `updates` chunk
            // with key "topicWorker" — track how many have fired.
            if (u.topicWorker?.topicPlans) {
              const tps = u.topicWorker.topicPlans as Array<{ topic: string }>;
              for (const tp of tps) seenWorkers.add(tp.topic);
            }
          }
          controller.enqueue(
            enc.encode(
              `data: ${JSON.stringify({
                mode,
                chunk,
                workersComplete: seenWorkers.size,
              })}\n\n`,
            ),
          );
        }

        // Persist the plan.
        if (finalPlan && typeof finalPlan === "object") {
          const saved = await createLearningPlan(
            userId,
            body.goal,
            body.targetDate,
            finalPlan as never,
          );
          controller.enqueue(
            enc.encode(
              `data: ${JSON.stringify({
                mode: "persisted",
                chunk: { planId: saved.id, plan: saved.plan },
              })}\n\n`,
            ),
          );
        }
        controller.enqueue(enc.encode("event: done\ndata: {}\n\n"));
      } catch (err) {
        controller.enqueue(
          enc.encode(
            `event: error\ndata: ${JSON.stringify({ error: String(err) })}\n\n`,
          ),
        );
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}

function sseSingleChunk(enc: TextEncoder, payload: unknown): Response {
  const stream = new ReadableStream({
    start(c) {
      c.enqueue(enc.encode(`data: ${JSON.stringify(payload)}\n\n`));
      c.enqueue(enc.encode("event: done\ndata: {}\n\n"));
      c.close();
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
    },
  });
}
