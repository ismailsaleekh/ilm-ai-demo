// The front-door router graph (ai-c3).
//
// Pattern: ROUTER (Anthropic: routing) — a cheap Haiku classifier
// returns a RouterDecision; a conditional edge dispatches to one
// of five destinations (four real, one clarification path).
//
//   START ──> classify ──> ┬──> companion ──> END
//                          ├──> quiz       ──> END
//                          ├──> plan       ──> END
//                          ├──> gap_report ──> END
//                          └──> ask_clarification ──> END

import {
  Annotation,
  MessagesAnnotation,
  StateGraph,
  START,
  END,
} from "@langchain/langgraph";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import { createModel } from "@/lib/ai/models";
import { getCheckpointer } from "@/lib/ai/checkpointer";
import { cacheable } from "@/lib/ai/prompts/shared.prompt";
import { ROUTER_PROMPT } from "@/lib/ai/prompts/router.prompt";
import {
  Intent,
  RouterDecision,
  ROUTER_CONFIDENCE_THRESHOLD,
  type RouterDecision as RouterDecisionType,
} from "@/lib/ai/schemas/router.schemas";

const State = Annotation.Root({
  ...MessagesAnnotation.spec,
  userId: Annotation<string>(),
  decision: Annotation<RouterDecisionType | null>(),
  /** The route taken — populated by each destination node so the route handler can read it. */
  destination: Annotation<string | null>(),
});
export type RouterState = typeof State.State;

// Classifier node — Haiku 4.5, structured output.
const classify = async (state: typeof State.State) => {
  const userMessage = (() => {
    const last = state.messages.at(-1);
    const c = last?.content;
    return typeof c === "string"
      ? c
      : Array.isArray(c)
        ? c
            .map((b) => (typeof b === "string" ? b : "text" in b ? b.text : ""))
            .join("\n")
        : "";
  })();
  const model = createModel("routing").withStructuredOutput(RouterDecision);
  const decision = await model.invoke([
    new SystemMessage({
      content: [cacheable(ROUTER_PROMPT, "5m")] as never,
    }),
    new HumanMessage(userMessage),
  ]);
  return { decision };
};

// Destination nodes — c3 shims that emit a `destination` field and
// end. c5 replaces these with real subgraph invocations.
const dest = (name: string) => async (_state: typeof State.State) => ({
  destination: name,
});

// The conditional-edge router function.
const route = (state: typeof State.State): string => {
  if (!state.decision) return "ask_clarification";
  const { intent, confidence } = state.decision;
  if (intent === "unclear" || confidence < ROUTER_CONFIDENCE_THRESHOLD) {
    return "ask_clarification";
  }
  return intent;
};

export const assistantGraph = new StateGraph(State)
  .addNode("classify", classify)
  .addNode("companion", dest("companion"))
  .addNode("quiz", dest("quiz"))
  .addNode("plan", dest("plan"))
  .addNode("gap_report", dest("gap_report"))
  .addNode("ask_clarification", dest("ask_clarification"))
  .addEdge(START, "classify")
  .addConditionalEdges("classify", route, {
    companion: "companion",
    quiz: "quiz",
    plan: "plan",
    gap_report: "gap_report",
    ask_clarification: "ask_clarification",
  })
  .addEdge("companion", END)
  .addEdge("quiz", END)
  .addEdge("plan", END)
  .addEdge("gap_report", END)
  .addEdge("ask_clarification", END)
  .compile({ checkpointer: getCheckpointer() });

// Re-export for callers that need the threshold.
export { Intent, ROUTER_CONFIDENCE_THRESHOLD };
