import { and, cosineDistance, desc, eq, sql } from "drizzle-orm";
import { db } from "../db/index.js";
import { documentChunks, documents, users } from "../db/schema.js";
import type {
  DocumentStore,
} from "../domain/document-ingestion.js";
import type { SearchDeps } from "../domain/document-search.js";
import { embedTexts } from "./embeddings.js";
import { translateQuery } from "./sarvam-translate.js";

const CHUNK_INSERT_BATCH_SIZE = 200;

export const documentStore: DocumentStore = {
  createDocument: async (input) => {
    const [row] = await db
      .insert(documents)
      .values({
        userId: input.userId,
        title: input.title,
        sourceName: input.sourceName,
        pageCount: input.pageCount,
        chunkCount: input.chunkCount,
        charCount: input.charCount,
        fileSizeBytes: input.fileSizeBytes,
        language: input.language,
      })
      .returning({ id: documents.id });
    return row;
  },
  addChunks: async (rows) => {
    for (let start = 0; start < rows.length; start += CHUNK_INSERT_BATCH_SIZE) {
      await db.insert(documentChunks).values(rows.slice(start, start + CHUNK_INSERT_BATCH_SIZE));
    }
  },
};

export const findDocumentForUser = async (userId: string, documentId: string) => {
  const [row] = await db
    .select({
      id: documents.id,
      title: documents.title,
      language: documents.language,
    })
    .from(documents)
    .where(and(eq(documents.userId, userId), eq(documents.id, documentId)));
  return row;
};

export const searchDocumentChunksByVector = async (
  userId: string,
  documentId: string,
  embedding: number[],
  k: number,
) => {
  const distance = cosineDistance(documentChunks.embedding, embedding);
  const rows = await db
    .select({
      content: documentChunks.content,
      page: documentChunks.page,
      similarity: sql<number>`1 - ${distance}`,
    })
    .from(documentChunks)
    .where(
      and(
        eq(documentChunks.userId, userId),
        eq(documentChunks.documentId, documentId),
      ),
    )
    .orderBy(distance)
    .limit(k);

  return rows.map((row) => ({
    content: row.content,
    page: row.page,
    score: Number(row.similarity),
  }));
};

export const makeSearchDeps = (): SearchDeps => ({
  getDocument: findDocumentForUser,
  searchChunks: searchDocumentChunksByVector,
  embed: embedTexts,
  translate: translateQuery,
});

export const listDocumentsForUser = async (userId: string) =>
  db
    .select({
      id: documents.id,
      title: documents.title,
      sourceName: documents.sourceName,
      status: documents.status,
      pageCount: documents.pageCount,
      chunkCount: documents.chunkCount,
      charCount: documents.charCount,
      fileSizeBytes: documents.fileSizeBytes,
      language: documents.language,
      createdAt: documents.createdAt,
    })
    .from(documents)
    .where(eq(documents.userId, userId))
    .orderBy(desc(documents.createdAt));

export const deleteDocumentForUser = async (userId: string, documentId: string) => {
  const deleted = await db
    .delete(documents)
    .where(and(eq(documents.userId, userId), eq(documents.id, documentId)))
    .returning({ id: documents.id });
  return deleted[0];
};

export const getActiveDocumentIdForUser = async (userId: string) => {
  const [row] = await db
    .select({ activeDocumentId: users.activeDocumentId })
    .from(users)
    .where(eq(users.id, userId));
  return row?.activeDocumentId ?? undefined;
};

export const activateDocumentForUser = async (
  userId: string,
  documentId: string,
) => {
  const document = await findDocumentForUser(userId, documentId);
  if (!document) return false;

  await db
    .update(users)
    .set({ activeDocumentId: documentId })
    .where(eq(users.id, userId));
  return true;
};
