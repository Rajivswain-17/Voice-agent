import { afterEach, describe, expect, test, vi } from "vitest";
import {
  attachVoiceSessionContext,
  browserToolRequestHandler,
  detachVoiceSessionContext,
  setSearchDocumentExecutor,
} from "../../src/lib/voice.js";

process.env.SARVAM_TOOL_SECRET = process.env.SARVAM_TOOL_SECRET ?? "test-secret";

const sessionId = "11111111-1111-4111-8111-111111111111";
const otherSessionId = "22222222-2222-4222-8222-222222222222";

const createRes = () => {
  const res: Record<string, unknown> = {};
  res.status = vi.fn((code: number) => {
    res.statusCode = code;
    return res;
  });
  res.json = vi.fn((body: unknown) => {
    res.body = body;
    return res;
  });
  return res as unknown as {
    status: ReturnType<typeof vi.fn>;
    json: ReturnType<typeof vi.fn>;
    statusCode?: number;
    body?: unknown;
  };
};

const createReq = (body: Record<string, unknown>) =>
  ({
    header: vi.fn(() => "Bearer test-secret"),
    body,
  }) as never;

const searchRequest = (query: unknown, k?: unknown) =>
  createReq({
    session_id: sessionId,
    tool_name: "search_document",
    ...(query !== undefined ? { query } : {}),
    ...(k !== undefined ? { k } : {}),
  });

describe("search_document voice tool", () => {
  afterEach(() => {
    detachVoiceSessionContext(sessionId);
    setSearchDocumentExecutor(undefined);
    vi.clearAllMocks();
  });

  test("returns 404 for unknown voice sessions", async () => {
    setSearchDocumentExecutor(vi.fn());
    const res = createRes();

    await browserToolRequestHandler(searchRequest("who is liable"), res as never);

    expect(res.statusCode).toBe(404);
    expect(res.body).toEqual({ error: "session_not_found" });
  });

  test("returns 503 when document search is not configured", async () => {
    attachVoiceSessionContext(sessionId, { userId: "user-1" });
    const res = createRes();

    await browserToolRequestHandler(searchRequest("who is liable"), res as never);

    expect(res.statusCode).toBe(503);
    expect(res.body).toEqual({ error: "document_search_not_configured" });
  });

  test("rejects requests without a usable query", async () => {
    attachVoiceSessionContext(sessionId, { userId: "user-1" });
    setSearchDocumentExecutor(vi.fn());
    const res = createRes();

    await browserToolRequestHandler(searchRequest("   "), res as never);

    expect(res.statusCode).toBe(400);
  });

  test("executes the search with the session owner and active document", async () => {
    attachVoiceSessionContext(sessionId, {
      userId: "user-42",
      activeDocumentId: "doc-9",
    });
    const executor = vi.fn(async () => ({
      status: "ready",
      context: "[1] (page 3) Payment terms.",
    }));
    setSearchDocumentExecutor(executor);
    const res = createRes();

    await browserToolRequestHandler(searchRequest("who is liable", 6), res as never);

    expect(executor).toHaveBeenCalledWith({
      userId: "user-42",
      documentId: "doc-9",
      query: "who is liable",
      k: 6,
    });
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({
      result: { status: "ready", context: "[1] (page 3) Payment terms." },
    });
  });

  test("reports no_active_document when the session has none attached", async () => {
    attachVoiceSessionContext(sessionId, { userId: "user-1" });
    const executor = vi.fn(async () => ({ status: "no_active_document" }));
    setSearchDocumentExecutor(executor);
    const res = createRes();

    await browserToolRequestHandler(searchRequest("summarize this"), res as never);

    expect(executor).toHaveBeenCalledWith(
      expect.objectContaining({ documentId: undefined, userId: "user-1" }),
    );
    expect(res.statusCode).toBe(200);
  });

  test("maps executor failures to a server error", async () => {
    attachVoiceSessionContext(sessionId, { userId: "user-1" });
    setSearchDocumentExecutor(
      vi.fn(async () => {
        throw new Error("qdrant down");
      }),
    );
    const res = createRes();

    await browserToolRequestHandler(searchRequest("anything"), res as never);

    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({ error: "Unable to search document" });
  });

  test("does not leak results across sessions", async () => {
    attachVoiceSessionContext(otherSessionId, { userId: "user-other" });
    setSearchDocumentExecutor(vi.fn());
    const res = createRes();

    await browserToolRequestHandler(searchRequest("private data?"), res as never);

    expect(res.statusCode).toBe(404);
    detachVoiceSessionContext(otherSessionId);
  });
});
