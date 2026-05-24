// The learning plan generator graph (ai-c4).
//
// Pattern: ORCHESTRATOR-WORKER with PARALLEL FAN-OUT via Send.
//
//   START ──> orchestrator ──> topicWorker (×K, parallel)
//                                          └──> synthesizer ──> END
//
// Per-node models:
//   - orchestrator → Opus 4.7   (createModel("reasoning"))
//   - topicWorker  → Sonnet 4.6 (createModel("generation"))
//   - synthesizer  → Opus 4.7   (createModel("reasoning"))
//
// Key invariant: `topicPlans` is written from parallel branches,
// so it MUST declare an aggregating reducer. Without it, LangGraph
// throws on concurrent writes — which is the right behavior. The
// `graph-shape-reviewer` sub-agent flags any change that removes
// the reducer.

import {
  Annotation,
  MessagesAnnotation,
  Send,
  StateGraph,
  START,
  END,
} from "@langchain/langgraph";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import { createModel } from "@/lib/ai/models";
import { getCheckpointer } from "@/lib/ai/checkpointer";
import { cacheable } from "@/lib/ai/prompts/shared.prompt";
import { PLAN_ORCHESTRATOR_PROMPT } from "@/lib/ai/prompts/plan-orchestrator.prompt";
import { PLAN_WORKER_PROMPT } from "@/lib/ai/prompts/plan-worker.prompt";
import { PLAN_SYNTHESIZER_PROMPT } from "@/lib/ai/prompts/plan-synthesizer.prompt";
import {
  PlanScaffold,
  TopicPlan,
  LearningPlan,
  type PlanScaffold as PlanScaffoldType,
  type TopicPlan as TopicPlanType,
  type LearningPlan as LearningPlanType,
} from "@/lib/ai/schemas/plan.schemas";
import { listMaterials } from "@/lib/dal/materials";
import { listCollections } from "@/lib/dal/collections";

const State = Annotation.Root({
  ...MessagesAnnotation.spec,
  userId: Annotation<string>(),
  goal: Annotation<string>(),
  targetDate: Annotation<string>(),
  scaffold: Annotation<PlanScaffoldType | null>(),
  /**
   * The per-topic plans produced by parallel workers. Aggregating
   * reducer — multiple workers append to this in parallel.
   *
   * The `graph-shape-reviewer` sub-agent flags any change that
   * removes this reducer.
   */
  topicPlans: Annotation<TopicPlanType[]>({
    reducer: (a, b) => [...a, ...b],
    default: () => [],
  }),
  /** Set when a worker is invoked via Send — its topic. */
  currentTopic: Annotation<string | null>(),
  /** The final merged plan. */
  plan: Annotation<LearningPlanType | null>(),
});
export type PlanState = typeof State.State;

// ─── orchestrator ───────────────────────────────────────────────

// budget-guard: 4000
const orchestrator = async (state: typeof State.State) => {
  const collections = await listCollections(state.userId);
  const materials = await listMaterials(state.userId);
  const model = createModel("reasoning").withStructuredOutput(PlanScaffold);
  const scaffold = await model.invoke([
    new SystemMessage({
      content: [cacheable(PLAN_ORCHESTRATOR_PROMPT, "5m")] as never,
    }),
    new HumanMessage(
      `Learner's goal: ${state.goal}\n` +
        `Target date: ${state.targetDate}\n\n` +
        `Collections (${collections.length}):\n${JSON.stringify(
          collections.map((c) => ({
            id: c.id,
            name: c.name,
            materialCount: c.materialCount,
          })),
          null,
          2,
        )}\n\n` +
        `Materials (${materials.length}):\n${JSON.stringify(
          materials.map((m) => ({
            id: m.id,
            filename: m.filename,
            collectionId: m.collectionId,
          })),
          null,
          2,
        )}\n\n` +
        `Produce a PlanScaffold.`,
    ),
  ]);
  return { scaffold };
};

// ─── parallel fan-out (Send API) ────────────────────────────────

const spawnWorkers = (state: typeof State.State) => {
  if (!state.scaffold) return [END];
  return state.scaffold.topics.map(
    (topic) =>
      new Send("topicWorker", {
        ...state,
        currentTopic: topic,
      } satisfies typeof State.State),
  );
};

// ─── topicWorker ────────────────────────────────────────────────

const topicWorker = async (state: typeof State.State) => {
  if (!state.scaffold || !state.currentTopic) {
    return { topicPlans: [] };
  }
  // We give each worker the FULL scaffold + its own assigned topic.
  // This is the Cognition discipline: every worker shares the same
  // upstream decisions; only the topic differs.
  const materials = await listMaterials(state.userId);
  const model = createModel("generation").withStructuredOutput(TopicPlan);
  const tp = await model.invoke([
    new SystemMessage({
      content: [cacheable(PLAN_WORKER_PROMPT, "5m")] as never,
    }),
    new HumanMessage(
      `Scaffold:\n${JSON.stringify(state.scaffold, null, 2)}\n\n` +
        `Your assigned topic: "${state.currentTopic}"\n\n` +
        `Available materials:\n${JSON.stringify(
          materials.map((m) => ({
            id: m.id,
            filename: m.filename,
            collectionId: m.collectionId,
          })),
          null,
          2,
        )}\n\n` +
        `Produce a TopicPlan for ONLY your assigned topic.`,
    ),
  ]);
  return { topicPlans: [tp] };
};

// ─── synthesizer ────────────────────────────────────────────────

// budget-guard: 8000
const synthesizer = async (state: typeof State.State) => {
  if (!state.scaffold || state.topicPlans.length === 0) {
    return { plan: null };
  }
  const model = createModel("reasoning").withStructuredOutput(LearningPlan);
  const plan = await model.invoke([
    new SystemMessage({
      content: [cacheable(PLAN_SYNTHESIZER_PROMPT, "5m")] as never,
    }),
    new HumanMessage(
      `Scaffold:\n${JSON.stringify(state.scaffold, null, 2)}\n\n` +
        `Topic plans (${state.topicPlans.length}):\n${JSON.stringify(state.topicPlans, null, 2)}\n\n` +
        `Synthesize into a single LearningPlan. ` +
        `Set generatedAt to ${new Date().toISOString()}. ` +
        `Set pendingApproval to true.`,
    ),
  ]);
  return { plan };
};

export const planGraph = new StateGraph(State)
  .addNode("orchestrator", orchestrator)
  .addNode("topicWorker", topicWorker)
  .addNode("synthesizer", synthesizer)
  .addEdge(START, "orchestrator")
  .addConditionalEdges("orchestrator", spawnWorkers, ["topicWorker", END])
  .addEdge("topicWorker", "synthesizer")
  .addEdge("synthesizer", END)
  .compile({ checkpointer: getCheckpointer() });
