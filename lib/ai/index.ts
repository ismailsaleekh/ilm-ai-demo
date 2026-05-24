// Public surface of the AI orchestration layer.
//
// Re-export the symbols an app route / a graph file will actually
// import. Internal details (e.g., the singleton state inside
// `checkpointer.ts`) stay module-private.

export {
  AI_ENABLED,
  LANGSMITH_ENABLED,
  AIDisabledError,
  requireAIEnabled,
  demoModeResponse,
  type DemoModeResponse,
} from "./config";

export {
  createModel,
  modelIdFor,
  MODEL_IDS,
  MODEL_PRICING,
  type ModelTier,
} from "./models";

export { getCheckpointer, setupCheckpointer } from "./checkpointer";

export {
  listMaterialsTool,
  readMaterialTool,
  listCollectionsTool,
  buildMaterialsToolkit,
} from "./tools/materials.tools";

export {
  cacheable,
  systemWithCache,
  ILM_AI_BASE_PREAMBLE,
  type CacheableBlock,
} from "./prompts/shared.prompt";

export {
  Citation,
  MaterialReference,
  Language,
} from "./schemas/shared.schemas";
