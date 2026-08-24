import { describe, expect, test } from "vitest";
import {
  detectIndicScript,
  formatChunksAsContext,
  parseSearchToolArguments,
  splitText,
  SEARCH_DEFAULT_K,
  SEARCH_MAX_K,
} from "../../src/domain/documents.js";

describe("splitText", () => {
  test("returns a single chunk for short text", () => {
    expect(splitText("Hello world")).toEqual(["Hello world"]);
  });

  test("returns no chunks for empty text", () => {
    expect(splitText("   \n\t ")).toEqual([]);
  });

  test("respects custom chunk size", () => {
    const text = Array.from({ length: 40 }, (_, i) => `word${i}`).join(" ");
    const chunks = splitText(text, { chunkSize: 60, overlap: 10 });
    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(60);
    }
    const rejoined = chunks.join("|");
    for (const word of ["word0", "word20", "word39"]) {
      expect(rejoined).toContain(word);
    }
  });

  test("prefers paragraph boundaries over sentence boundaries", () => {
    const paragraphs = [
      `Para one ${"a".repeat(80)}.`,
      `Para two ${"b".repeat(80)}.`,
      `Para three ${"c".repeat(80)}.`,
      `Para four ${"d".repeat(80)}.`,
    ].join("\n\n");
    const chunks = splitText(paragraphs, { chunkSize: 120, overlap: 0 });
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks[0]).toMatch(/^Para one/);
    expect(chunks[0].endsWith(".")).toBe(true);
  });

  test("hard splits text without any separator", () => {
    const text = "x".repeat(300);
    const chunks = splitText(text, { chunkSize: 100, overlap: 0 });
    expect(chunks).toHaveLength(3);
    expect(chunks.every((chunk) => chunk.length === 100)).toBe(true);
  });

  test("overlap keeps trailing context across consecutive chunks", () => {
    const words = Array.from({ length: 100 }, (_, i) => `w${i}`).join(" ");
    const chunks = splitText(words, { chunkSize: 90, overlap: 30 });
    for (let i = 1; i < chunks.length; i++) {
      const firstWord = chunks[i].split(" ")[0];
      expect(firstWord).not.toBe("");
      expect(chunks[i - 1]).toContain(firstWord);
      expect(chunks[i - 1].lastIndexOf(firstWord)).toBeGreaterThanOrEqual(
        chunks[i - 1].length - 40,
      );
    }
  });

  test("caps overlap at half the chunk size", () => {
    const text = Array.from({ length: 50 }, (_, i) => `w${i}`).join(" ");
    const chunks = splitText(text, { chunkSize: 40, overlap: 500 });
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((chunk) => chunk.length <= 40)).toBe(true);
  });
});

describe("detectIndicScript", () => {
  test("detects Devanagari as Hindi", () => {
    expect(detectIndicScript("यह एक उदाहरण वाक्य है")).toBe("hi-IN");
  });

  test("detects Odia script", () => {
    expect(detectIndicScript("ଏହା ଏକ ଉଦାହରଣ")).toBe("or-IN");
  });

  test("detects Tamil script", () => {
    expect(detectIndicScript("இது ஒரு உதாரணம்")).toBe("ta-IN");
  });

  test("falls back to English for latin text", () => {
    expect(detectIndicScript("Explain section 3 of the contract")).toBe(
      "en-IN",
    );
  });

  test("picks the dominant script in mixed text", () => {
    expect(detectIndicScript("hello यह अधिक है world")).toBe("hi-IN");
  });
});

describe("parseSearchToolArguments", () => {
  test("parses query with defaults", () => {
    expect(parseSearchToolArguments({ query: "What is section 3?" })).toEqual({
      query: "What is section 3?",
      k: SEARCH_DEFAULT_K,
    });
  });

  test("clamps k into the allowed range", () => {
    expect(parseSearchToolArguments({ query: "q", k: 99 })?.k).toBe(
      SEARCH_MAX_K,
    );
    expect(parseSearchToolArguments({ query: "q", k: 0 })?.k).toBe(1);
    expect(parseSearchToolArguments({ query: "q", k: "7" })?.k).toBe(7);
  });

  test("rejects missing or oversized queries", () => {
    expect(parseSearchToolArguments({})).toBeUndefined();
    expect(parseSearchToolArguments({ query: "   " })).toBeUndefined();
    expect(parseSearchToolArguments({ query: "x".repeat(2001) })).toBeUndefined();
    expect(parseSearchToolArguments({ query: 42 })).toBeUndefined();
  });
});

describe("formatChunksAsContext", () => {
  test("formats numbered citations with page numbers", () => {
    expect(
      formatChunksAsContext([
        { content: "First chunk", page: 2, score: 0.9 },
        { content: "Second chunk", page: 7, score: 0.8 },
      ]),
    ).toBe("[1] (page 2) First chunk\n\n[2] (page 7) Second chunk");
  });

  test("handles empty results", () => {
    expect(formatChunksAsContext([])).toBe("");
  });
});
