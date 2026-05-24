// The learning companion graph (ai-c1).
//
// Pattern: SEQUENTIAL PIPELINE (Anthropic: prompt chaining).
//
//   START ──> fetchMaterial ──> groundAnswer ──> END
//
// Two nodes. The first reads the user's selected material text
// (DAL-scoped; cross-user requests return null). The second invokes
// Sonnet 4.6 with `withStructuredOutput(CompanionAnswer)` so the
// answer is grammar-constrained to the Zod schema.
//
// Compiled with `getCheckpointer()` so per-`thread_id` conversation
// state persists across requests (the route handler uses
// `user-${userId}-companion-${conversationId}`).

import {
  Annotation,
  MessagesAnnotation,
  StateGraph,
  START,
  END,
} from "@langchain/langgraph";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { materials } from "@/lib/db/schema";
import { createModel } from "@/lib/ai/models";
import { getCheckpointer } from "@/lib/ai/checkpointer";
import { cacheable } from "@/lib/ai/prompts/shared.prompt";
import { COMPANION_PROMPT } from "@/lib/ai/prompts/companion.prompt";
import {
  CompanionAnswer,
  type CompanionAnswer as CompanionAnswerType,
} from "@/lib/ai/schemas/companion.schemas";

// State for the companion graph.
const State = Annotation.Root({
  ...MessagesAnnotation.spec,
  /** The authenticated user's id. Populated by the route handler. */
  userId: Annotation<string>(),
  /** The material the learner is asking about. Populated by the route handler from the request body. */
  materialId: Annotation<string | null>(),
  /** Populated by `fetchMaterial`. Null when not found or not owned by the user. */
  materialText: Annotation<string | null>(),
  /** The final structured answer. Populated by `groundAnswer`. */
  answer: Annotation<CompanionAnswerType | null>(),
});

// Node 1 — fetch the user's material content (DAL-scoped).
const fetchMaterial = async (state: typeof State.State) => {
  if (!state.materialId || !state.userId) {
    return { materialText: null };
  }
  const [row] = await db
    .select({ extractedText: materials.extractedText })
    .from(materials)
    .where(
      and(
        eq(materials.id, state.materialId),
        eq(materials.userId, state.userId),
      ),
    );
  // A miss (no row OR another user's material) returns null. The next
  // node treats null as the "please pick a material" gate.
  return { materialText: row?.extractedText ?? null };
};

// Node 2 — produce a grounded answer (or the gate response).
const groundAnswer = async (state: typeof State.State) => {
  // Gate: no material content → polite "pick a material" reply,
  // no LLM call needed.
  if (!state.materialText) {
    return {
      answer: {
        text:
          "I don't have that material loaded — pick one from your library " +
          "and ask again, and I'll ground my answer in its content.",
        citation: null,
        askedFollowup: false,
      } satisfies CompanionAnswerType,
    };
  }

  const question = (() => {
    const last = state.messages.at(-1);
    if (!last) return "";
    const c = last.content;
    return typeof c === "string"
      ? c
      : Array.isArray(c)
        ? c
            .map((b) => (typeof b === "string" ? b : "text" in b ? b.text : ""))
            .join("\n")
        : "";
  })();

  const model = createModel("generation", { streaming: true });
  const structured = model.withStructuredOutput(CompanionAnswer);

  const answer = await structured.invoke([
    new SystemMessage({
      // Cacheable system prefix (Anthropic prompt caching, 5m TTL).
      content: [cacheable(COMPANION_PROMPT, "5m")] as never,
    }),
    new HumanMessage(
      `Material id: ${state.materialId}\n\n` +
        `--- BEGIN MATERIAL CONTENT ---\n` +
        `${state.materialText}\n` +
        `--- END MATERIAL CONTENT ---\n\n` +
        `Learner's question: ${question}\n\n` +
        `Answer per the CompanionAnswer schema. Ground the citation's ` +
        `materialId at "${state.materialId}".`,
    ),
  ]);

  return { answer };
};

/**
 * The compiled companion graph. Singleton — built once per process,
 * invoked on every request with a thread-specific `configurable`.
 */
export const companionGraph = new StateGraph(State)
  .addNode("fetchMaterial", fetchMaterial)
  .addNode("groundAnswer", groundAnswer)
  .addEdge(START, "fetchMaterial")
  .addEdge("fetchMaterial", "groundAnswer")
  .addEdge("groundAnswer", END)
  .compile({ checkpointer: getCheckpointer() });

export type CompanionState = typeof State.State;
