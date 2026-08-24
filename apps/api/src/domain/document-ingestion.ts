import {
  detectIndicScript,
  splitText,
  type DocumentLanguage,
} from "./documents.js";

export class ScannedDocumentError extends Error {
  constructor() {
    super("Document appears to be scanned; extractable text is insufficient");
  }
}

export const MIN_INDEXABLE_CHARS = 100;

export type IngestedDocument = {
  documentId: string;
  title: string;
  pageCount: number;
  chunkCount: number;
  charCount: number;
  language: DocumentLanguage;
};

export type DocumentStore = {
  createDocument(input: {
    userId: string;
    title: string;
    sourceName?: string;
    pageCount: number;
    chunkCount: number;
    charCount: number;
    fileSizeBytes: number;
    language: string;
  }): Promise<{ id: string }>;
  addChunks(
    rows: Array<{
      documentId: string;
      userId: string;
      page: number;
      chunkIndex: number;
      content: string;
      embedding: number[];
    }>,
  ): Promise<void>;
};

export type IngestionDeps = {
  store: DocumentStore;
  extractPdf(data: Uint8Array): Promise<string[]>;
  embed(texts: string[]): Promise<number[][]>;
};

export type IngestionInput = {
  userId: string;
  pdf: Uint8Array;
  title: string;
  sourceName?: string;
  fileSizeBytes: number;
};

type PendingChunk = {
  page: number;
  chunkIndex: number;
  content: string;
};

export const ingestDocument = async (
  deps: IngestionDeps,
  input: IngestionInput,
): Promise<IngestedDocument> => {
  const pages = await deps.extractPdf(input.pdf);
  const charCount = pages.reduce((sum, page) => sum + page.length, 0);
  if (charCount < MIN_INDEXABLE_CHARS) {
    throw new ScannedDocumentError();
  }

  const pendingChunks: PendingChunk[] = [];
  for (const [pageIndex, page] of pages.entries()) {
    splitText(page).forEach((content, chunkIndex) => {
      pendingChunks.push({ page: pageIndex + 1, chunkIndex, content });
    });
  }
  if (pendingChunks.length === 0) {
    throw new ScannedDocumentError();
  }

  const embeddings = await deps.embed(
    pendingChunks.map((chunk) => chunk.content),
  );

  const sample = pages.slice(0, 5).join("\n").slice(0, 4000);
  const language = detectIndicScript(sample);

  const { id } = await deps.store.createDocument({
    userId: input.userId,
    title: input.title,
    sourceName: input.sourceName,
    pageCount: pages.length,
    chunkCount: pendingChunks.length,
    charCount,
    fileSizeBytes: input.fileSizeBytes,
    language,
  });

  await deps.store.addChunks(
    pendingChunks.map((chunk, index) => ({
      documentId: id,
      userId: input.userId,
      page: chunk.page,
      chunkIndex: chunk.chunkIndex,
      content: chunk.content,
      embedding: embeddings[index],
    })),
  );

  return {
    documentId: id,
    title: input.title,
    pageCount: pages.length,
    chunkCount: pendingChunks.length,
    charCount,
    language,
  };
};
