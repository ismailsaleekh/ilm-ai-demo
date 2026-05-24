// app/api/ai/gaps/route.ts
//
// POST /api/ai/gaps — generates a draft gap report (PAUSES via
// interrupt at awaitApproval) OR resumes a paused graph with an
// approve/discard decision.
//
//   action: "generate"     → invoke graph fresh; expect to pause
//   action: "resume",
//   decision: approve|discard,
//   threadId               → invoke with Command({ resume })

import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import {
  AIDisabledError,
  demoModeResponse,
  requireAIEnabled,
} from "@/lib/ai/config";
import { Command } from "@langchain/langgraph";
import { gapDetectionGraph } from "@/lib/ai/graphs/gap-detection.graph";

export const runtime = "nodejs";

const GenerateBody = z.object({
  action: z.literal("generate"),
});

const ResumeBody = z.object({
  action: z.literal("resume"),
  threadId: z.string().min(1),
  decision: z.enum(["approve", "discard"]),
});

const Body = z.discriminatedUnion("action", [GenerateBody, ResumeBody]);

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

  try {
    requireAIEnabled();
  } catch (e) {
    if (e instanceof AIDisabledError) {
      return NextResponse.json({
        ...demoModeResponse("gap detection"),
      });
    }
    throw e;
  }

  if (body.action === "generate") {
    const threadId = `user-${userId}-gaps-${crypto.randomUUID()}`;
    const result = await gapDetectionGraph.invoke(
      {
        userId,
        history: [],
        chosenConcepts: [],
        currentConcept: null,
        struggles: [],
        draftReport: null,
        approved: null,
        messages: [],
      },
      {
        configurable: { thread_id: threadId },
      },
    );
    // Was the graph paused at the interrupt?
    const interrupt = (result as Record<string, unknown>).__interrupt__;
    if (interrupt) {
      const ivs = Array.isArray(interrupt) ? interrupt : [interrupt];
      return NextResponse.json({
        paused: true,
        threadId,
        interrupt: ivs[0],
      });
    }
    return NextResponse.json({
      paused: false,
      threadId,
      report: result.draftReport,
    });
  }

  // resume path
  const result = await gapDetectionGraph.invoke(
    new Command({ resume: body.decision }),
    { configurable: { thread_id: body.threadId } },
  );
  return NextResponse.json({
    paused: false,
    threadId: body.threadId,
    approved: result.approved === true,
    report: result.draftReport,
  });
}
