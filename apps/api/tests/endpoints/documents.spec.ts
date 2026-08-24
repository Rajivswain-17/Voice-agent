import { testEndpoint } from "express-zod-api";
import { afterEach, describe, expect, test, vi } from "vitest";
import { resetDbMocks } from "../helpers/db.js";
import { resetAuthUser, setAuthUser } from "../helpers/auth.js";

vi.mock("../../src/db/index.js", async () => {
  const { db } = await import("../helpers/db.js");
  return { db };
});

vi.mock("../../src/auth.js", async () => {
  const { createAuthenticatedEndpointsFactory } = await import(
    "../helpers/auth.js"
  );
  return { authenticatedEndpointsFactory: createAuthenticatedEndpointsFactory() };
});

vi.mock("../../src/lib/document-store.js", async () => {
  const { vi: vitestVi } = await import("vitest");
  return {
    listDocumentsForUser: vitestVi.fn(),
    deleteDocumentForUser: vitestVi.fn(),
    getActiveDocumentIdForUser: vitestVi.fn(),
    activateDocumentForUser: vitestVi.fn(),
    makeSearchDeps: vitestVi.fn(() => ({
      getDocument: async () => ({
        id: "11111111-1111-4111-8111-111111111111",
        title: "Contract",
        language: "en-IN",
      }),
      searchChunks: async () => [
        { content: "Chunk A", page: 1, score: 0.9 },
      ],
      embed: async () => [[0.1]],
    })),
  };
});

const { listDocumentsEndpoint, searchDocumentsEndpoint, deleteDocumentEndpoint, activateDocumentEndpoint } =
  await import("../../src/endpoints/documents.js");
const {
  listDocumentsForUser,
  deleteDocumentForUser,
  getActiveDocumentIdForUser,
  activateDocumentForUser,
} = await import("../../src/lib/document-store.js");

const uuid = "11111111-1111-4111-8111-111111111111";

describe("documents endpoints", () => {
  afterEach(() => {
    resetAuthUser();
    resetDbMocks();
    vi.clearAllMocks();
  });

  test("listDocumentsEndpoint paginates the user's documents", async () => {
    setAuthUser({ id: "user-123" });
    (getActiveDocumentIdForUser as ReturnType<typeof vi.fn>).mockResolvedValue(
      uuid,
    );
    (listDocumentsForUser as ReturnType<typeof vi.fn>).mockResolvedValue([
      {
        id: uuid,
        title: "Contract",
        sourceName: null,
        status: "ready",
        pageCount: 12,
        chunkCount: 34,
        charCount: 56_000,
        language: "en-IN",
        createdAt: new Date("2026-01-01T00:00:00.000Z"),
      },
      {
        id: "22222222-2222-4222-8222-222222222222",
        title: "Book",
        sourceName: null,
        status: "ready",
        pageCount: 5,
        chunkCount: 9,
        charCount: 9_000,
        fileSizeBytes: 1_100_000,
        language: "en-IN",
        createdAt: new Date("2026-02-01T00:00:00.000Z"),
      },
    ]);

    const { responseMock } = await testEndpoint({
      endpoint: listDocumentsEndpoint,
      requestProps: { method: "GET", query: { limit: "1", offset: "1" } },
    });

    expect(responseMock._getStatusCode()).toBe(200);
    expect(responseMock._getJSONData()).toMatchObject({
      status: "success",
      data: {
        total: 2,
        limit: 1,
        offset: 1,
        items: [
          expect.objectContaining({
            id: "22222222-2222-4222-8222-222222222222",
            title: "Book",
            isActive: false,
          }),
        ],
      },
    });
    expect(listDocumentsForUser).toHaveBeenCalledWith("user-123");
    expect(getActiveDocumentIdForUser).toHaveBeenCalledWith("user-123");
  });

  test("activateDocumentEndpoint marks an owned document active", async () => {
    setAuthUser({ id: "user-123" });
    (activateDocumentForUser as ReturnType<typeof vi.fn>).mockResolvedValue(
      true,
    );

    const { responseMock } = await testEndpoint({
      endpoint: activateDocumentEndpoint,
      requestProps: { method: "PUT", params: { document_id: uuid } },
    });

    expect(responseMock._getStatusCode()).toBe(200);
    expect(responseMock._getJSONData()).toEqual({
      status: "success",
      data: { success: true, document_id: uuid },
    });
    expect(activateDocumentForUser).toHaveBeenCalledWith("user-123", uuid);
  });

  test("activateDocumentEndpoint 404s for foreign documents", async () => {
    setAuthUser({ id: "user-123" });
    (activateDocumentForUser as ReturnType<typeof vi.fn>).mockResolvedValue(
      false,
    );

    const { responseMock } = await testEndpoint({
      endpoint: activateDocumentEndpoint,
      requestProps: { method: "PUT", params: { document_id: uuid } },
    });

    expect(responseMock._getStatusCode()).toBe(404);
  });

  test("searchDocumentsEndpoint returns chunks with page numbers", async () => {
    setAuthUser({ id: "user-123" });

    const { responseMock } = await testEndpoint({
      endpoint: searchDocumentsEndpoint,
      requestProps: {
        method: "POST",
        body: { document_id: uuid, query: "What is section 3?", k: 3 },
      },
    });

    expect(responseMock._getStatusCode()).toBe(200);
    const body = responseMock._getJSONData();
    expect(body.status).toBe("success");
    expect(body.data).toMatchObject({
      document_title: "Contract",
      query_language: "en-IN",
      document_language: "en-IN",
    });
    expect(body.data.chunks[0]).toMatchObject({
      content: "Chunk A",
      page: 1,
      score: 0.9,
    });
  });

  test("deleteDocumentEndpoint deletes an owned document", async () => {
    setAuthUser({ id: "user-123" });
    (deleteDocumentForUser as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: uuid,
    });

    const { responseMock } = await testEndpoint({
      endpoint: deleteDocumentEndpoint,
      requestProps: { method: "DELETE", params: { document_id: uuid } },
    });

    expect(responseMock._getStatusCode()).toBe(200);
    expect(responseMock._getJSONData()).toEqual({
      status: "success",
      data: { success: true },
    });
    expect(deleteDocumentForUser).toHaveBeenCalledWith("user-123", uuid);
  });

  test("rejects invalid search queries", async () => {
    setAuthUser({ id: "user-123" });

    const { responseMock } = await testEndpoint({
      endpoint: searchDocumentsEndpoint,
      requestProps: {
        method: "POST",
        body: { document_id: uuid, query: "" },
      },
    });

    expect(responseMock._getStatusCode()).toBe(400);
  });
});
