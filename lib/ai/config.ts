// AI-orchestration configuration.
//
// AI_ENABLED is the demo-mode gate. It mirrors the integration-config
// pattern from Session 1 (`lib/config/integrations.ts`): the app boots
// and renders cleanly with a placeholder API key, all AI routes return
// a canned demo response, and the UI shows an honest "AI demo mode"
// banner. Set a real `ANTHROPIC_API_KEY` and the app goes live —
// nothing else changes.
//
// Why this matters:
//   - The mentor can present every file and every route in the demo
//     without booting Anthropic (and without paying tokens).
//   - Students who clone the repo can explore without paying.
//   - CI runs without a real key.

/**
 * Which LLM provider backs the AI features.
 *
 *   "openrouter" — OpenRouter gateway (OpenAI-compatible). Used when
 *                  OPENROUTER_API_KEY is set. All tiers map to one
 *                  model (see lib/ai/models.ts).
 *   "anthropic"  — direct Anthropic (the documented canonical demo;
 *                  per-tier Haiku/Sonnet/Opus picking).
 *   "none"       — demo mode (no live key); routes return canned
 *                  responses.
 *
 * OpenRouter takes precedence when both keys are present.
 */
export type AIProvider = "openrouter" | "anthropic" | "none";

function isLiveKey(key: string | undefined): boolean {
  if (!key) return false;
  if (key.trim() === "") return false;
  // S1 integration-config convention: "placeholder…" is treated as unset.
  if (key.toLowerCase().startsWith("placeholder")) return false;
  return true;
}

export const AI_PROVIDER: AIProvider = (() => {
  if (isLiveKey(process.env.OPENROUTER_API_KEY)) return "openrouter";
  if (isLiveKey(process.env.ANTHROPIC_API_KEY)) return "anthropic";
  return "none";
})();

/** True if a live provider (OpenRouter or Anthropic) is configured. */
export const AI_ENABLED: boolean = AI_PROVIDER !== "none";

/** True if LangSmith tracing is configured. Optional; off by default. */
export const LANGSMITH_ENABLED: boolean = (() => {
  if (!process.env.LANGSMITH_API_KEY) return false;
  if (process.env.LANGSMITH_TRACING !== "true") return false;
  return true;
})();

/**
 * Custom error thrown when an AI-only code path runs under demo mode.
 * Route handlers catch this and return the canned demo response.
 */
export class AIDisabledError extends Error {
  readonly code = "AI_DISABLED" as const;
  constructor(message = "AI features are in demo mode (placeholder API key).") {
    super(message);
    this.name = "AIDisabledError";
  }
}

/**
 * Guard for callers that require a live Anthropic API key. Route
 * handlers wrap their logic in `try { requireAIEnabled(); ... } catch`
 * and translate the error to a 503 with a structured demo-mode body.
 */
export function requireAIEnabled(): void {
  if (!AI_ENABLED) throw new AIDisabledError();
}

/**
 * The canned demo-mode response body shape. Route handlers return this
 * (as JSON or SSE-formatted) when `AI_ENABLED` is false.
 */
export interface DemoModeResponse {
  demoMode: true;
  message: string;
  setupHint: string;
}

/** Build a canned demo-mode response for a given feature label. */
export function demoModeResponse(feature: string): DemoModeResponse {
  return {
    demoMode: true,
    message: `${feature} is in demo mode (placeholder API key).`,
    setupHint:
      "Set ANTHROPIC_API_KEY (or OPENROUTER_API_KEY) in .env to enable live AI responses.",
  };
}
