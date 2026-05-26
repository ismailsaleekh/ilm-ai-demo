// app/api/ai/companion/route.ts
//
// POST /api/ai/companion — streams a learning-companion graph run.
//
// Source-of-truth: openspec/specs/ai-companion/spec.md
//
// The handler:
//   1. Authenticates via Auth.js (rejects 401 if no session).
//   2. Parses the request body (Zod-validated).
//   3. Guards `requireAIEnabled()` — translates AIDisabledError into
//      a 200 SSE response carrying `demoModeResponse(...)`.
//   4. Streams `companionGraph` with `streamMode: ["messages", "updates"]`
//      and forwards each chunk as a `data: {...}` SSE event.
//
// `userId` is sourced from `session.user.id` ONLY — never from the
// request body. This is the per-user isolation rule from Session 1.

import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { HumanMessage } from "@langchain/core/messages";
import { auth } from "@/lib/auth";
import {
  AIDisabledError,
  demoModeResponse,
  requireAIEnabled,
} from "@/lib/ai/config";
import { companionGraph } from "@/lib/ai/graphs/companion.graph";

export const runtime = "nodejs";
// AI orchestration uses Node-only APIs (Postgres checkpointer,
// streaming via async iteration). Force the Node runtime.

const RequestBody = z.object({
  materialId: z.string().min(1).nullable(),
  question: z.string().min(1).max(4000),
  conversationId: z.string().min(1).max(64),
});

export async function POST(req: NextRequest) {
  // 1. Auth.
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const userId = session.user.id;

  // 2. Parse body.
  let body: z.infer<typeof RequestBody>;
  try {
    body = RequestBody.parse(await req.json());
  } catch (err) {
    return NextResponse.json(
      { error: "invalid request body", details: String(err) },
      { status: 400 },
    );
  }

  const encoder = new TextEncoder();

  // 3. Demo-mode guard.
  try {
    requireAIEnabled();
  } catch (e) {
    if (e instanceof AIDisabledError) {
      const stream = new ReadableStream({
        start(controller) {
          const chunk = demoModeResponse("learning companion");
          controller.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({ mode: "demo", chunk })}\n\n` +
                `event: done\ndata: {}\n\n`,
            ),
          );
          controller.close();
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
    throw e;
  }

  // 4. Stream the graph. Options are passed inline (an extracted
  // `const config` widens the type and breaks LangGraph's multi-mode
  // stream overload resolution).
  const stream = new ReadableStream({
    async start(controller) {
      try {
        for await (const [mode, chunk] of await companionGraph.stream(
          {
            userId,
            materialId: body.materialId,
            materialText: null,
            answer: null,
            messages: [new HumanMessage(body.question)],
          },
          {
            configurable: {
              thread_id: `user-${userId}-companion-${body.conversationId}`,
            },
            streamMode: ["messages", "updates"] as const,
          },
        )) {
          controller.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({ mode, chunk })}\n\n`,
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

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
