import { z } from "zod";
import { ez } from "express-zod-api";
import createError from "http-errors";
import { authenticatedEndpointsFactory } from "../auth.js";
import {
  activateDocumentForUser,
  deleteDocumentForUser,
  getActiveDocumentIdForUser,
  listDocumentsForUser,
  makeSearchDeps,
} from "../lib/document-store.js";
import { searchDocument } from "../domain/document-search.js";
import { SUPPORTED_DOCUMENT_LANGUAGES } from "../domain/documents.js";

type ApiEndpoint = ReturnType<typeof authenticatedEndpointsFactory.build>;

const documentSummarySchema = z.object({
  id: z.string().uuid().describe("Document identifier"),
  title: z.string(),
  sourceName: z.string().optional().nullable(),
  status: z.enum(["ready", "failed"]),
  pageCount: z.number().int(),
  chunkCount: z.number().int(),
  charCount: z.number().int(),
  fileSizeBytes: z.number().int().describe("Original PDF size in bytes"),
  language: z.string(),
  isActive: z
    .boolean()
    .describe("Whether this document is the active context for voice Q&A"),
  createdAt: z.string().describe("Indexing timestamp"),
});

const retrievedChunkSchema = z.object({
  content: z.string(),
  page: z.number().int().describe("Page number the chunk came from"),
  score: z.number().describe("Cosine similarity to the query"),
});

export const listDocumentsEndpoint: ApiEndpoint =
  authenticatedEndpointsFactory.build({
    method: "get",
    input: z.object({
      limit: z.coerce.number().int().min(1).max(100).default(20),
      offset: z.coerce.number().int().min(0).default(0),
    }),
    tag: "documents",
    description:
      "Lists the documents the authenticated user has indexed, newest first.",
    summary: "List indexed documents",
    output: z.object({
      items: z.array(documentSummarySchema),
      total: z.number().int(),
      limit: z.number().int(),
      offset: z.number().int(),
    }),
    handler: async ({ input, ctx }) => {
      const [rows, activeDocumentId] = await Promise.all([
        listDocumentsForUser(ctx.authUser.id),
        getActiveDocumentIdForUser(ctx.authUser.id),
      ]);
      return {
        items: rows
          .slice(input.offset, input.offset + input.limit)
          .map((row) => ({
            ...row,
            sourceName: row.sourceName ?? undefined,
            isActive: row.id === activeDocumentId,
            createdAt: row.createdAt.toISOString(),
          })),
        total: rows.length,
        limit: input.limit,
        offset: input.offset,
      };
    },
  });

export const searchDocumentsEndpoint: ApiEndpoint =
  authenticatedEndpointsFactory.build({
    method: "post",
    input: z.object({
      document_id: z.string().uuid().describe("Indexed document to search"),
      query: z.string().min(1).max(2000).describe("Natural language question"),
      query_language: z
        .enum(SUPPORTED_DOCUMENT_LANGUAGES)
        .optional()
        .describe(
          "Override detected query language; enables cross-lingual translation",
        ),
      k: z.coerce.number().int().min(1).max(10).default(4),
    }),
    tag: "documents",
    description:
      "Semantic search over an indexed document. Queries in Hindi/Odia/Tamil are translated to the document language before embedding.",
    summary: "Search an indexed document",
    output: z.object({
      document_title: z.string(),
      query_language: z.string(),
      document_language: z.string(),
      translated_query: z.string().optional(),
      chunks: z.array(retrievedChunkSchema),
    }),
    handler: async ({ input, ctx }) => {
      const result = await searchDocument(makeSearchDeps(), {
        userId: ctx.authUser.id,
        documentId: input.document_id,
        query: input.query,
        ...(input.query_language ? { queryLanguage: input.query_language } : {}),
        k: input.k,
      });
      if (result.status === "not_found") {
        throw createError(404, "Document not found");
      }
      return {
        document_title: result.documentTitle,
        query_language: result.queryLanguage,
        document_language: result.documentLanguage,
        ...(result.translatedQuery
          ? { translated_query: result.translatedQuery }
          : {}),
        chunks: result.chunks,
      };
    },
  });

export const deleteDocumentEndpoint: ApiEndpoint =
  authenticatedEndpointsFactory.build({
    method: "delete",
    input: z.object({
      document_id: z.string().uuid().describe("Document to remove"),
    }),
    tag: "documents",
    description:
      "Deletes an indexed document and all of its vector chunks for the authenticated user.",
    summary: "Delete an indexed document",
    output: z.object({ success: z.boolean() }),
    handler: async ({ input, ctx }) => {
      const deleted = await deleteDocumentForUser(
        ctx.authUser.id,
        input.document_id,
      );
      if (!deleted) throw createError(404, "Document not found");
      return { success: true };
    },
  });

export const activateDocumentEndpoint: ApiEndpoint =
  authenticatedEndpointsFactory.build({
    method: "put",
    input: z.object({
      document_id: z
        .string()
        .uuid()
        .describe("Owned indexed document to mark as active"),
    }),
    tag: "documents",
    description:
      "Marks one of the user's indexed documents as the active context that voice sessions use for deep multi-page search.",
    summary: "Set the active document",
    output: z.object({
      success: z.boolean(),
      document_id: z.string().uuid(),
    }),
    handler: async ({ input, ctx }) => {
      const activated = await activateDocumentForUser(
        ctx.authUser.id,
        input.document_id,
      );
      if (!activated) throw createError(404, "Document not found");
      return { success: true, document_id: input.document_id };
    },
  });
