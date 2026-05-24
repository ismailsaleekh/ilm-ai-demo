// app/api/ai/assistant/route.ts
//
// POST /api/ai/assistant — the front-door router endpoint.
//
// For ai-c3, the route runs the router graph, surfaces the intent +
// confidence + clarification to the UI, and (for destinations that
// already exist as features) emits a `redirect` hint so the UI can
// navigate. Destinations that don't exist yet (`plan`, `gap_report`
// before ai-c4/ai-c5) get a "feature coming soon" stub.
//
// In ai-c5 this route is extended to delegate into the destination
// subgraphs directly so the assistant is a true unified entry.

import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import {
  AIDisabledError,
  demoModeResponse,
  requireAIEnabled,
} from "@/lib/ai/config";
import { HumanMessage } from "@langchain/core/messages";
import {
  assistantGraph,
  ROUTER_CONFIDENCE_THRESHOLD,
} from "@/lib/ai/graphs/router.graph";

export const runtime = "nodejs";

const Body = z.object({
  message: z.string().min(1).max(2000),
  conversationId: z.string().min(1).max(64),
});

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

  const enc = new TextEncoder();

  try {
    requireAIEnabled();
  } catch (e) {
    if (e instanceof AIDisabledError) {
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(
            enc.encode(
              `data: ${JSON.stringify({
                mode: "demo",
                chunk: demoModeResponse("front-door router"),
              })}\n\n`,
            ),
          );
          controller.enqueue(enc.encode("event: done\ndata: {}\n\n"));
          controller.close();
        },
      });
      return new Response(stream, {
        headers: {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache, no-transform",
        },
      });
    }
    throw e;
  }

  let finalDecision: unknown = null;
  let destination: string | null = null;

  const stream = new ReadableStream({
    async start(controller) {
      try {
        for await (const [mode, chunk] of await assistantGraph.stream(
          {
            userId,
            decision: null,
            destination: null,
            messages: [new HumanMessage(body.message)],
          },
          {
            configurable: {
              thread_id: `user-${userId}-assistant-${body.conversationId}`,
            },
            streamMode: ["messages", "updates"] as const,
          },
        )) {
          if (mode === "updates") {
            const u = chunk as Record<
              string,
              { decision?: unknown; destination?: string }
            >;
            if (u.classify?.decision) finalDecision = u.classify.decision;
            for (const node of Object.keys(u)) {
              if (u[node]?.destination) destination = u[node].destination!;
            }
          }
          controller.enqueue(
            enc.encode(`data: ${JSON.stringify({ mode, chunk })}\n\n`),
          );
        }

        // After the graph completes, emit a structured summary the UI
        // can act on without re-parsing the updates stream.
        controller.enqueue(
          enc.encode(
            `data: ${JSON.stringify({
              mode: "decision",
              chunk: {
                decision: finalDecision,
                destination,
                redirectHint: redirectFor(destination),
                threshold: ROUTER_CONFIDENCE_THRESHOLD,
              },
            })}\n\n`,
          ),
        );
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

function redirectFor(destination: string | null): string | null {
  switch (destination) {
    case "companion":
      return "/chat";
    case "quiz":
      return "/quiz";
    case "plan":
      return "/plan"; // exists from ai-c4
    case "gap_report":
      return "/gaps"; // exists from ai-c5
    default:
      return null;
  }
}
