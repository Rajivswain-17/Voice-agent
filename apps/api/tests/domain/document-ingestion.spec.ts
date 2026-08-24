import { describe, expect, test, vi } from "vitest";
import {
  ingestDocument,
  ScannedDocumentError,
  type DocumentStore,
  type IngestionDeps,
} from "../../src/domain/document-ingestion.js";

const createStore = (overrides: Partial<DocumentStore> = {}) => ({
  createDocument: vi.fn(async () => ({ id: "doc-123" })),
  addChunks: vi.fn(async () => undefined),
  ...overrides,
});

const createDeps = (
  pages: string[],
  overrides: Partial<IngestionDeps> = {},
): IngestionDeps => ({
  store: createStore(),
  extractPdf: vi.fn(async () => pages),
  embed: vi.fn(async (texts: string[]) => texts.map((_, i) => [i, 0.5])),
  ...overrides,
});

describe("ingestDocument", () => {
  test("rejects PDFs with too little extractable text", async () => {
    const deps = createDeps(["short page", "   "]);

    await expect(
      ingestDocument(deps, {
        userId: "user-1",
        pdf: new Uint8Array([1]),
        title: "Scan",
      }),
    ).rejects.toBeInstanceOf(ScannedDocumentError);
    expect(deps.embed).not.toHaveBeenCalled();
    expect(deps.store.createDocument).not.toHaveBeenCalled();
  });

  test("indexes page-tagged chunks with embeddings and counts", async () => {
    const longPageOne = Array.from({ length: 300 }, (_, i) => `p1w${i}`).join(" ");
    const deps = createDeps([longPageOne, "Second page body text."]);

    const result = await ingestDocument(deps, {
      userId: "user-1",
      pdf: new Uint8Array([1]),
      title: "Contract",
      sourceName: "contract.pdf",
    });

    expect(result).toMatchObject({
      documentId: "doc-123",
      pageCount: 2,
      language: "en-IN",
    });
    expect(result.chunkCount).toBeGreaterThan(2);

    expect(deps.store.createDocument).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "user-1",
        title: "Contract",
        sourceName: "contract.pdf",
        pageCount: 2,
        chunkCount: result.chunkCount,
        language: "en-IN",
      }),
    );

    const chunkRows = (deps.store.addChunks as ReturnType<typeof vi.fn>).mock
      .calls[0][0] as Array<{
      documentId: string;
      userId: string;
      page: number;
      chunkIndex: number;
      content: string;
      embedding: number[];
    }>;
    expect(chunkRows).toHaveLength(result.chunkCount);
    expect(chunkRows.every((row) => row.documentId === "doc-123")).toBe(true);
    expect(chunkRows.every((row) => row.userId === "user-1")).toBe(true);
    expect(chunkRows.filter((row) => row.page === 1)).toHaveLength(
      result.chunkCount - 1,
    );
    expect(
      chunkRows.every(
        (row, index) =>
          typeof row.content === "string" && row.embedding.length > 0,
      ),
    ).toBe(true);

    expect(deps.embed).toHaveBeenCalledTimes(1);
    const embeddedTexts = (deps.embed as ReturnType<typeof vi.fn>).mock
      .calls[0][0] as string[];
    expect(embeddedTexts).toHaveLength(result.chunkCount);
  });

  test("detects the dominant Indic script of the sampled pages", async () => {
    const hindiText = `यह एक लंबा हिंदी पैराग्राफ है। `.repeat(20);
    const deps = createDeps([hindiText]);

    const result = await ingestDocument(deps, {
      userId: "user-1",
      pdf: new Uint8Array([1]),
      title: "Hindi book",
    });

    expect(result.language).toBe("hi-IN");
  });

  test("propagates extraction failures", async () => {
    const failure = new Error("corrupt pdf");
    const deps = createDeps([], {
      extractPdf: vi.fn(async () => {
        throw failure;
      }),
    });

    await expect(
      ingestDocument(deps, {
        userId: "user-1",
        pdf: new Uint8Array([1]),
        title: "Broken",
      }),
    ).rejects.toBe(failure);
    expect(deps.store.createDocument).not.toHaveBeenCalled();
  });
});
