// tests/unit/ai-tools-materials.test.ts
//
// Tests that the material-reading tool factories preserve DAL
// isolation: a tool built with `userId = u1` cannot return data
// belonging to `userId = u2`. The DAL is mocked; the test asserts
// the wrapper plumbs the userId through correctly.

import { describe, it, expect, vi, beforeEach } from "vitest";

const listMaterialsMock = vi.fn();
const getMaterialMock = vi.fn();
const listCollectionsMock = vi.fn();
const dbSelectMock = vi.fn();

vi.mock("@/lib/dal/materials", () => ({
  listMaterials: (...args: unknown[]) => listMaterialsMock(...args),
  getMaterial: (...args: unknown[]) => getMaterialMock(...args),
}));

vi.mock("@/lib/dal/collections", () => ({
  listCollections: (...args: unknown[]) => listCollectionsMock(...args),
}));

vi.mock("@/lib/db", () => ({
  db: {
    select: () => ({
      from: () => ({
        where: () => dbSelectMock(),
      }),
    }),
  },
}));

beforeEach(() => {
  listMaterialsMock.mockReset();
  getMaterialMock.mockReset();
  listCollectionsMock.mockReset();
  dbSelectMock.mockReset();
});

describe("listMaterialsTool", () => {
  it("passes the bound userId to the DAL, not a tool-call arg", async () => {
    const { listMaterialsTool } = await import("@/lib/ai/tools/materials.tools");
    listMaterialsMock.mockResolvedValue([
      {
        id: "m-1",
        filename: "a.pdf",
        contentType: "application/pdf",
        sizeBytes: 1024,
        kind: "file",
        collectionId: null,
        createdAt: new Date("2026-05-24T00:00:00Z"),
      },
    ]);
    dbSelectMock.mockResolvedValue([{ id: "m-1", extractedText: "hello" }]);

    const tool = listMaterialsTool("user-42");
    const out = (await tool.invoke({})) as string;

    expect(listMaterialsMock).toHaveBeenCalledWith("user-42");
    const parsed = JSON.parse(out);
    expect(parsed[0]).toMatchObject({
      id: "m-1",
      filename: "a.pdf",
      hasExtractedText: true,
    });
  });

  it("reports hasExtractedText: false when the column is null", async () => {
    const { listMaterialsTool } = await import("@/lib/ai/tools/materials.tools");
    listMaterialsMock.mockResolvedValue([
      {
        id: "m-1",
        filename: "a.pdf",
        contentType: "application/pdf",
        sizeBytes: 1024,
        kind: "file",
        collectionId: null,
        createdAt: new Date("2026-05-24T00:00:00Z"),
      },
    ]);
    dbSelectMock.mockResolvedValue([{ id: "m-1", extractedText: null }]);

    const tool = listMaterialsTool("user-42");
    const out = JSON.parse((await tool.invoke({})) as string);

    expect(out[0].hasExtractedText).toBe(false);
  });
});

describe("readMaterialTool", () => {
  it("returns 'not found' when the material is not owned by this user", async () => {
    const { readMaterialTool } = await import("@/lib/ai/tools/materials.tools");
    // Cross-user request: DAL returns null.
    getMaterialMock.mockResolvedValue(null);

    const tool = readMaterialTool("user-42");
    const out = JSON.parse(
      (await tool.invoke({ materialId: "m-belongs-to-someone-else" })) as string,
    );

    expect(out.found).toBe(false);
    // Critically: did NOT leak any of m's actual content.
    expect(out).not.toHaveProperty("extractedText");
  });

  it("returns extractedText when present", async () => {
    const { readMaterialTool } = await import("@/lib/ai/tools/materials.tools");
    getMaterialMock.mockResolvedValue({
      id: "m-1",
      filename: "a.pdf",
      contentType: "application/pdf",
      sizeBytes: 1024,
      kind: "file",
      collectionId: null,
      createdAt: new Date("2026-05-24T00:00:00Z"),
    });
    dbSelectMock.mockResolvedValue([{ extractedText: "hello world" }]);

    const tool = readMaterialTool("user-42");
    const out = JSON.parse(
      (await tool.invoke({ materialId: "m-1" })) as string,
    );

    expect(out.found).toBe(true);
    expect(out.extractedText).toBe("hello world");
  });

  it("returns a warning when extractedText is null", async () => {
    const { readMaterialTool } = await import("@/lib/ai/tools/materials.tools");
    getMaterialMock.mockResolvedValue({
      id: "m-1",
      filename: "a.pdf",
      contentType: "application/pdf",
      sizeBytes: 1024,
      kind: "file",
      collectionId: null,
      createdAt: new Date("2026-05-24T00:00:00Z"),
    });
    dbSelectMock.mockResolvedValue([{ extractedText: null }]);

    const tool = readMaterialTool("user-42");
    const out = JSON.parse(
      (await tool.invoke({ materialId: "m-1" })) as string,
    );

    expect(out.found).toBe(true);
    expect(out.extractedText).toBeNull();
    expect(out.warning).toContain("no extracted text");
  });
});

describe("listCollectionsTool", () => {
  it("scopes by the bound userId", async () => {
    const { listCollectionsTool } = await import(
      "@/lib/ai/tools/materials.tools"
    );
    listCollectionsMock.mockResolvedValue([
      { id: "c-1", name: "Algebra", materialCount: 3, createdAt: new Date() },
    ]);

    const tool = listCollectionsTool("user-42");
    const out = JSON.parse((await tool.invoke({})) as string);

    expect(listCollectionsMock).toHaveBeenCalledWith("user-42");
    expect(out[0]).toMatchObject({
      id: "c-1",
      name: "Algebra",
      materialCount: 3,
    });
  });
});
