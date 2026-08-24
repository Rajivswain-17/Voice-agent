import {
  detectIndicScript,
  formatChunksAsContext,
  type DocumentLanguage,
  type RetrievedChunk,
} from "./documents.js";

export class DocumentSearchError extends Error {}

export type SearchableDocument = {
  id: string;
  title: string;
  language: string;
};

export type SearchDeps = {
  getDocument(
    userId: string,
    documentId: string,
  ): Promise<SearchableDocument | undefined>;
  searchChunks(
    userId: string,
    documentId: string,
    embedding: number[],
    k: number,
  ): Promise<Array<{ content: string; page: number; score: number }>>;
  embed(texts: string[]): Promise<number[][]>;
  translate?(input: {
    text: string;
    sourceLanguage: string;
    targetLanguage: string;
  }): Promise<string | undefined>;
};

export type SearchDocumentInput = {
  userId: string;
  documentId: string;
  query: string;
  queryLanguage?: DocumentLanguage;
  k?: number;
};

export type SearchResult =
  | { status: "not_found" }
  | {
      status: "ready";
      documentTitle: string;
      queryLanguage: DocumentLanguage;
      documentLanguage: string;
      translatedQuery?: string;
      chunks: RetrievedChunk[];
      context: string;
    };

export const searchDocument = async (
  deps: SearchDeps,
  input: SearchDocumentInput,
): Promise<SearchResult> => {
  const document = await deps.getDocument(input.userId, input.documentId);
  if (!document) return { status: "not_found" };

  const queryLanguage = input.queryLanguage ?? detectIndicScript(input.query);
  let effectiveQuery = input.query;
  let translatedQuery: string | undefined;

  if (queryLanguage !== document.language && deps.translate) {
    translatedQuery = await deps.translate({
      text: input.query,
      sourceLanguage: queryLanguage,
      targetLanguage: document.language,
    });
    if (translatedQuery) effectiveQuery = translatedQuery;
  }

  const [embedding] = await deps.embed([effectiveQuery]);
  if (!embedding) {
    throw new DocumentSearchError("Embedding provider returned no vector");
  }

  const chunks = await deps.searchChunks(
    input.userId,
    input.documentId,
    embedding,
    input.k ?? 4,
  );

  return {
    status: "ready",
    documentTitle: document.title,
    queryLanguage,
    documentLanguage: document.language,
    ...(translatedQuery ? { translatedQuery } : {}),
    chunks,
    context: formatChunksAsContext(chunks),
  };
};
