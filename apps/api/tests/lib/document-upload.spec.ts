import { afterEach, describe, expect, test, vi } from "vitest";
import {
  MAX_DOCUMENT_BYTES,
  createDocumentUploadRequestHandler,
} from "../../src/lib/document-upload.js";
import { EmbeddingError } from "../../src/lib/embeddings.js";
import { PdfExtractionError } from "../../src/lib/pdf.js";
import { ScannedDocumentError } from "../../src/domain/document-ingestion.js";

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
  res.header = vi.fn();
  return res as unknown as {
    status: ReturnType<typeof vi.fn>;
    json: ReturnType<typeof vi.fn>;
    statusCode?: number;
    body?: unknown;
  };
};

const createReq = (
  overrides: Partial<{ headers: Record<string, string>; body: unknown; query: Record<string, string>; header: unknown }> = {},
) =>
  ({
    headers: overrides.headers ?? {},
    body: overrides.body ?? Buffer.from("pdf-bytes"),
    query: overrides.query ?? {},
    header: vi.fn(() => undefined),
  }) as never;

const baseDeps = () => ({
  authenticate: vi.fn(async () => ({ user: { id: "user-1" } })),
  ingest: vi.fn(async (input: { userId: string; title: string }) => ({
    documentId: "doc-1",
    title: input.title,
    pageCount: 3,
    chunkCount: 8,
    charCount: 4000,
    language: "en-IN" as const,
  })),
  maxBytes: MAX_DOCUMENT_BYTES,
});

describe("document upload request handler", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  test("rejects unauthenticated uploads", async () => {
    const deps = { ...baseDeps(), authenticate: vi.fn(async () => null) };
    const handler = createDocumentUploadRequestHandler(deps);
    const res = createRes();

    await handler(createReq(), res as never, vi.fn());

    expect(res.statusCode).toBe(401);
    expect(res.body).toEqual({ error: "Authentication required" });
    expect(deps.ingest).not.toHaveBeenCalled();
  });

  test("rejects non-buffer bodies", async () => {
    const deps = baseDeps();
    const handler = createDocumentUploadRequestHandler(deps);
    const res = createRes();

    await handler(createReq({ body: { some: "json" } }), res as never, vi.fn());

    expect(res.statusCode).toBe(415);
    expect(deps.ingest).not.toHaveBeenCalled();
  });

  test("rejects oversized PDFs with the 5 MB message", async () => {
    const deps = { ...baseDeps(), maxBytes: 4 };
    const handler = createDocumentUploadRequestHandler(deps);
    const res = createRes();

    await handler(createReq(), res as never, vi.fn());

    expect(res.statusCode).toBe(413);
    expect(res.body).toMatchObject({
      error: "file_too_large",
      message:
        "File size exceeds the 5 MB limit. Please upload a smaller PDF.",
    });
    expect(deps.ingest).not.toHaveBeenCalled();
  });

  test("indexes an authenticated PDF upload", async () => {
    const deps = baseDeps();
    const handler = createDocumentUploadRequestHandler(deps);
    const res = createRes();

    await handler(
      createReq({ headers: { cookie: "session=abc" }, query: { title: "My Contract" } }),
      res as never,
      vi.fn(),
    );

    expect(res.statusCode).toBe(201);
    expect(res.body).toEqual({
      document_id: "doc-1",
      title: "My Contract",
      page_count: 3,
      chunk_count: 8,
      char_count: 4000,
      language: "en-IN",
    });
    expect(deps.authenticate).toHaveBeenCalledWith({ cookie: "session=abc" });
    expect(deps.ingest).toHaveBeenCalledWith({
      userId: "user-1",
      pdf: new Uint8Array(Buffer.from("pdf-bytes")),
      title: "My Contract",
      fileSizeBytes: 9,
    });
  });

  test("maps scanned PDFs to a dedicated status", async () => {
    const deps = {
      ...baseDeps(),
      ingest: vi.fn(async () => {
        throw new ScannedDocumentError();
      }),
    };
    const handler = createDocumentUploadRequestHandler(deps);
    const res = createRes();

    await handler(createReq(), res as never, vi.fn());

    expect(res.statusCode).toBe(422);
    expect(res.body).toMatchObject({ error: "scanned_pdf_unsupported" });
  });

  test("maps invalid PDFs to a dedicated status", async () => {
    const deps = {
      ...baseDeps(),
      ingest: vi.fn(async () => {
        throw new PdfExtractionError("bad xref");
      }),
    };
    const handler = createDocumentUploadRequestHandler(deps);
    const res = createRes();

    await handler(createReq(), res as never, vi.fn());

    expect(res.statusCode).toBe(422);
    expect(res.body).toMatchObject({ error: "invalid_pdf" });
  });

  test("maps embedding provider failures upstream", async () => {
    const deps = {
      ...baseDeps(),
      ingest: vi.fn(async () => {
        throw new EmbeddingError();
      }),
    };
    const handler = createDocumentUploadRequestHandler(deps);
    const res = createRes();

    await handler(createReq(), res as never, vi.fn());

    expect(res.statusCode).toBe(502);
    expect(res.body).toMatchObject({ error: "embedding_unavailable" });
  });

  test("returns a generic error otherwise", async () => {
    const deps = {
      ...baseDeps(),
      ingest: vi.fn(async () => {
        throw new Error("boom");
      }),
    };
    const handler = createDocumentUploadRequestHandler(deps);
    const res = createRes();

    await handler(createReq(), res as never, vi.fn());

    expect(res.statusCode).toBe(500);
    expect(res.body).toMatchObject({ error: "Unable to index document" });
  });
});
