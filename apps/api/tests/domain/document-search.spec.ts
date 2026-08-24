import { describe, expect, test, vi } from "vitest";
import { searchDocument, type SearchDeps } from "../../src/domain/document-search.js";

const baseDeps = (overrides: Partial<SearchDeps> = {}): SearchDeps => ({
  getDocument: vi.fn(async () => ({
    id: "doc-1",
    title: "Contract PDF",
    language: "en-IN",
  })),
  searchChunks: vi.fn(async () => [
    { content: "Section 3 covers payments.", page: 3, score: 0.91 },
    { content: "Termination clause follows.", page: 4, score: 0.72 },
  ]),
  embed: vi.fn(async () => [[0.1, 0.2, 0.3]]),
  ...overrides,
});

describe("searchDocument", () => {
  test("returns not_found when the document does not exist for the user", async () => {
    const deps = baseDeps({
      getDocument: vi.fn(async () => undefined),
    });

    const result = await searchDocument(deps, {
      userId: "user-1",
      documentId: "missing",
      query: "hello",
    });

    expect(result).toEqual({ status: "not_found" });
    expect(deps.embed).not.toHaveBeenCalled();
    expect(deps.searchChunks).not.toHaveBeenCalled();
  });

  test("skips translation when query and document languages match", async () => {
    const translate = vi.fn();
    const deps = baseDeps({ translate });

    const result = await searchDocument(deps, {
      userId: "user-1",
      documentId: "doc-1",
      query: "What is section 3?",
      k: 2,
    });

    expect(translate).not.toHaveBeenCalled();
    expect(result.status).toBe("ready");
    if (result.status !== "ready") return;
    expect(result.queryLanguage).toBe("en-IN");
    expect(result.translatedQuery).toBeUndefined();
    expect(deps.embed).toHaveBeenCalledWith(["What is section 3?"]);
    expect(deps.searchChunks).toHaveBeenCalledWith(
      "user-1",
      "doc-1",
      [0.1, 0.2, 0.3],
      2,
    );
  });

  test("translates Indic queries to the document language before embedding", async () => {
    const translate = vi
      .fn()
      .mockResolvedValue("What are the payment terms in section 3?");
    const deps = baseDeps({ translate });

    const result = await searchDocument(deps, {
      userId: "user-1",
      documentId: "doc-1",
      query: "धारा 3 में भुगतान की शर्तें क्या हैं?",
    });

    expect(translate).toHaveBeenCalledWith({
      text: "धारा 3 में भुगतान की शर्तें क्या हैं?",
      sourceLanguage: "hi-IN",
      targetLanguage: "en-IN",
    });
    expect(result.status).toBe("ready");
    if (result.status !== "ready") return;
    expect(result.queryLanguage).toBe("hi-IN");
    expect(result.translatedQuery).toBe(
      "What are the payment terms in section 3?",
    );
    expect(deps.embed).toHaveBeenCalledWith([
      "What are the payment terms in section 3?",
    ]);
  });

  test("falls back to the raw query when translation fails", async () => {
    const translate = vi.fn().mockResolvedValue(undefined);
    const deps = baseDeps({ translate });

    const result = await searchDocument(deps, {
      userId: "user-1",
      documentId: "doc-1",
      query: "ଏହା କଣ?",
    });

    expect(deps.embed).toHaveBeenCalledWith(["ଏହା କଣ?"]);
    expect(result.status).toBe("ready");
    if (result.status !== "ready") return;
    expect(result.translatedQuery).toBeUndefined();
  });

  test("formats retrieved chunks into a citable context string", async () => {
    const result = await searchDocument(baseDeps(), {
      userId: "user-1",
      documentId: "doc-1",
      query: "section 3",
    });

    expect(result.status).toBe("ready");
    if (result.status !== "ready") return;
    expect(result.context).toContain("[1] (page 3) Section 3 covers payments.");
    expect(result.context).toContain("[2] (page 4) Termination clause");
  });
});
