# Pattern catalog — the four production multi-agent shapes

Anthropic's "Building Effective Agents" (Dec 2024) names these
canonical patterns. LangGraph names their implementations slightly
differently. Both names below; pick by capability.

---

## 1. Sequential pipeline
*(Anthropic: prompt chaining · LangGraph: chain of nodes)*

```
START ──> A ──> B ──> C ──> END
```

**Use when:** the task decomposes into a fixed sequence of
subtasks, each subtask's output is the next's input.

**Example (Ilm AI):** companion chat = `fetchMaterial` →
`groundAnswer` → `END`. Two-step pipeline with a gate when no
material is available.

**LangGraph shape:**
```typescript
const graph = new StateGraph(State)
  .addNode("A", nodeA)
  .addNode("B", nodeB)
  .addEdge(START, "A")
  .addEdge("A", "B")
  .addEdge("B", END)
  .compile({ checkpointer });
```

**Failure mode:** hidden coupling — node B silently assumes node
A emitted a certain field. Schema-at-boundary fixes this; the
`schema-boundary-reviewer` sub-agent enforces it.

---

## 2. Router
*(Anthropic: routing · LangGraph: conditional edge from a classifier)*

```
                ┌────────┐
                │ router │
                └────┬───┘
            ┌───────┼────────┬────────┐
            ▼       ▼        ▼        ▼
          A         B        C        D (clarification)
```

**Use when:** distinct input categories are handled better by
specialists than by a generalist. The router is cheap (Haiku 4.5)
because it's just classification.

**Example (Ilm AI):** front-door dispatcher — Haiku classifier
returns `companion | quiz | plan | gap_report | unclear`. Route to
the corresponding sub-graph. If confidence < 0.65, route to
clarification.

**LangGraph shape:**
```typescript
const route = (state: State) => {
  if (!state.decision || state.decision.confidence < 0.65) {
    return "ask_clarification";
  }
  return state.decision.intent; // "A" | "B" | "C"
};

const graph = new StateGraph(State)
  .addNode("classify", classify)
  .addNode("A", nodeA)
  .addNode("B", nodeB)
  .addNode("C", nodeC)
  .addNode("ask_clarification", askClarification)
  .addEdge(START, "classify")
  .addConditionalEdges("classify", route, {
    A: "A", B: "B", C: "C",
    ask_clarification: "ask_clarification",
  })
  .compile({ checkpointer });
```

**Failure mode:** misroute. ALWAYS have a fallback "ask for
clarification" path; never silently choose the wrong specialist.

---

## 3. Parallel fan-out
*(Anthropic: parallelization — sectioning or voting · LangGraph: Send API)*

```
       ──> planner ──>  ┌──> A ──┐
                        ├──> B ──┼──> synthesizer ──>
                        └──> C ──┘
```

**Sectioning:** different subtasks in parallel (one per topic).
**Voting:** same task N times for confidence (3 reviewers, majority
wins).

**Use when:** independent subtasks can be parallelized; the
synthesizer can merge their outputs.

**Example (Ilm AI):** learning plan = planner picks topics → N
workers in parallel (one per topic) → synthesizer merges.

**LangGraph shape:**
```typescript
import { Send } from "@langchain/langgraph";

const spawnWorkers = (state: State) =>
  state.topics.map((topic) =>
    new Send("worker", { ...state, currentTopic: topic }),
  );

const graph = new StateGraph(State)
  .addNode("planner", planner)
  .addNode("worker", worker)
  .addNode("synthesizer", synthesizer)
  .addEdge(START, "planner")
  .addConditionalEdges("planner", spawnWorkers, ["worker"])
  .addEdge("worker", "synthesizer")
  .addEdge("synthesizer", END)
  .compile({ checkpointer });
```

**Critical:** any state field that multiple parallel branches write
to MUST have an aggregating reducer:
```typescript
topicPlans: Annotation<TopicPlan[]>({
  reducer: (a, b) => [...a, ...b],
  default: () => [],
}),
```
Without the reducer, LangGraph throws (concurrent writes to the
same key are not allowed). The `graph-shape-reviewer` sub-agent
flags this.

**Failure mode:** race conditions / colliding state writes; or
implicit decisions diverging across workers. Pre-compute
cross-cutting decisions in the planner; pass identical scaffolding
to every worker.

---

## 4. Orchestrator-worker
*(Anthropic: orchestrator-workers · LangGraph: supervisor / hierarchical)*

```
   ──> orchestrator ──> [decides at RUNTIME how many workers,
                         what each does]
              │
        ┌─────┼─────┐
        ▼     ▼     ▼
        W1    W2    W3       (Send API — count decided at runtime)
              │
              ▼
        synthesizer ──> END
```

**Use when:** subtasks are decided at runtime (NOT knowable in
advance) — distinguishes this from parallel fan-out. The most
powerful and most failure-prone pattern.

**Example (Ilm AI):** gap-report agent — orchestrator reads N quiz
sessions, decides which K concepts to dig into, spawns K worker
agents (one per concept), synthesizes a personalized report.

**Anthropic's own multi-agent research system** is this pattern.
+90.2% over single-agent Opus 4 on their internal evals. But 15× chat
token usage — 80% of performance variance was just token spend.

**Failure mode:** token cost explosion + state divergence between
workers (Cognition's "implicit decisions" problem). Use shared
state, not implicit context. Budget guards on Opus calls.

---

## Bonus — evaluator-optimizer
*(Anthropic: evaluator-optimizer)*

A refinement loop: generator + critic, iterate to quality. We
**mention** but don't demo this in Session 2. Anthropic's Code
Review uses it on top of parallel fan-out.

---

## Decision rules — when to use what

1. **Can you write down the steps in advance?**
   - YES → workflow (sequential / router / parallel fan-out).
   - NO  → orchestrator-worker.

2. **Are subtasks INDEPENDENT (reads, not writes)?**
   - YES → parallel fan-out is safe.
   - NO  → stay single-threaded (Cognition's principle).

3. **Is the value of the task >> 15× token cost?**
   - YES → multi-agent justified.
   - NO  → single agent with good tools.

4. **Do all participants need the same context?**
   - YES → single-threaded; multi-agent will diverge.
   - NO  → multi-agent OK.

When in doubt: **start with sequential pipeline. Add complexity
only where it pays for itself.**
