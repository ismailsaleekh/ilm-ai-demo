// LangChain tools that expose the user's materials to AI agents.
//
// Critical invariant (per Session 1's DAL-isolation rule):
// every call MUST pass `userId` — sourced from the Auth.js session
// in the route handler — through to the DAL. Tools do NOT take
// userId from the model's tool-call args; they take it from the
// graph's typed state, which the route handler populates from the
// authenticated session.
//
// This means an AI agent cannot impersonate another user by
// "imagining" a userId in a tool call. The userId is bound at the
// graph-invocation boundary, not at the tool boundary.

import { tool } from "langchain";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { materials } from "@/lib/db/schema";
import { listMaterials, getMaterial } from "@/lib/dal/materials";
import { listCollections } from "@/lib/dal/collections";

/**
 * Tool factory: list_materials.
 *
 * Returns a closure-bound tool that always queries scoped by the
 * `userId` passed to the factory. The agent calls
 * `list_materials({})` (no args) and gets back materials for the
 * authenticated user only.
 */
export function listMaterialsTool(userId: string) {
  return tool(
    async () => {
      const ms = await listMaterials(userId);
      // For "hasExtractedText" we need a second projection that
      // reads the extracted_text column — the existing MaterialView
      // does not include it. We do a narrow indexed lookup keyed by
      // the userId for isolation.
      const rows = await db
        .select({ id: materials.id, extractedText: materials.extractedText })
        .from(materials)
        .where(eq(materials.userId, userId));
      const hasText = new Map(rows.map((r) => [r.id, !!r.extractedText]));
      return JSON.stringify(
        ms.map((m) => ({
          id: m.id,
          filename: m.filename,
          contentType: m.contentType,
          kind: m.kind,
          collectionId: m.collectionId,
          createdAt: m.createdAt.toISOString(),
          hasExtractedText: hasText.get(m.id) ?? false,
        })),
        null,
        2,
      );
    },
    {
      name: "list_materials",
      description:
        "List the user's uploaded materials with id, filename, " +
        "collection, and whether extracted text is available. " +
        "Returns a JSON array. Use to discover which materials exist " +
        "before reading one with `read_material`.",
      schema: z.object({}),
    },
  );
}

/**
 * Tool factory: read_material.
 *
 * Reads the full extracted text of a single material by id, scoped
 * to the user. Returns null in the JSON wrapper if the material is
 * not found OR if the user does not own it (cross-user reads return
 * 404-equivalent, per Session 1's DAL contract).
 */
export function readMaterialTool(userId: string) {
  return tool(
    async ({ materialId }: { materialId: string }) => {
      // The existing DAL `getMaterial(userId, id)` returns the view
      // without the extracted_text column. We do a narrow query that
      // joins it in, keyed by the userId for isolation.
      const m = await getMaterial(userId, materialId);
      if (!m) {
        return JSON.stringify({
          found: false,
          error: "Material not found or not owned by this user.",
        });
      }
      const [row] = await db
        .select({ extractedText: materials.extractedText })
        .from(materials)
        .where(and(eq(materials.id, materialId), eq(materials.userId, userId)));
      const extractedText = row?.extractedText ?? null;
      if (!extractedText) {
        return JSON.stringify({
          found: true,
          id: m.id,
          filename: m.filename,
          extractedText: null,
          warning:
            "This material has no extracted text yet; cannot ground answers in its content.",
        });
      }
      return JSON.stringify({
        found: true,
        id: m.id,
        filename: m.filename,
        extractedText,
      });
    },
    {
      name: "read_material",
      description:
        "Read the full extracted text of a single material by id. " +
        "Use after `list_materials` to ground a response in the " +
        "actual content. Returns JSON with `found` and either " +
        "`extractedText` or an error.",
      schema: z.object({
        materialId: z
          .string()
          .min(1)
          .describe("The id of the material to read, as returned by list_materials."),
      }),
    },
  );
}

/**
 * Tool factory: list_collections.
 *
 * Returns the user's named collections. Useful for routing the
 * companion to a topic, or for the plan generator to know which
 * topics map to which collections.
 */
export function listCollectionsTool(userId: string) {
  return tool(
    async () => {
      const cs = await listCollections(userId);
      return JSON.stringify(
        cs.map((c) => ({
          id: c.id,
          name: c.name,
          materialCount: c.materialCount,
        })),
        null,
        2,
      );
    },
    {
      name: "list_collections",
      description:
        "List the user's named collections (id + name). A collection is a " +
        "user-named folder of materials.",
      schema: z.object({}),
    },
  );
}

/**
 * Build the standard read-only material toolkit for a given user.
 * Used as a default tool set by single-agent companion-style graphs.
 */
export function buildMaterialsToolkit(userId: string) {
  return [
    listMaterialsTool(userId),
    readMaterialTool(userId),
    listCollectionsTool(userId),
  ];
}
