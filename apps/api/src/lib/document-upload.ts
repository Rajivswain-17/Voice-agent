import type { RequestHandler } from "express";
import type { IncomingHttpHeaders } from "node:http";
import { fromNodeHeaders } from "better-auth/node";
import { auth } from "../auth.js";
import {
  ingestDocument,
  ScannedDocumentError,
  type IngestedDocument,
  type IngestionInput,
} from "../domain/document-ingestion.js";
import { documentStore } from "./document-store.js";
import { embedTexts, EmbeddingError } from "./embeddings.js";
import { extractPdfPages, PdfExtractionError } from "./pdf.js";

export const MAX_DOCUMENT_BYTES = 25 * 1024 * 1024;

export type UploadSession = { user: { id: string } };

export type DocumentUploadDeps = {
  authenticate(headers: IncomingHttpHeaders): Promise<UploadSession | null>;
  ingest(input: IngestionInput): Promise<IngestedDocument>;
  maxBytes: number;
};

const sanitizeTitle = (value: string | undefined) => {
  const cleaned = (value ?? "").replace(/[\r\n]+/g, " ").trim();
  return cleaned ? cleaned.slice(0, 200) : "Untitled document";
};

export const createDocumentUploadRequestHandler =
  (deps: DocumentUploadDeps): RequestHandler =>
  async (request, response) => {
    let session: UploadSession | null;
    try {
      session = await deps.authenticate(request.headers);
    } catch {
      session = null;
    }
    if (!session) {
      response.status(401).json({ error: "Authentication required" });
      return;
    }

    const body = request.body;
    if (!Buffer.isBuffer(body) || body.length === 0) {
      response
        .status(415)
        .json({ error: "Expected a PDF upload with Content-Type application/pdf" });
      return;
    }
    if (body.length > deps.maxBytes) {
      response.status(413).json({
        error: "file_too_large",
        message: "File size exceeds the 5 MB limit. Please upload a smaller PDF.",
      });
      return;
    }

    const requestedTitle =
      typeof request.query.title === "string"
        ? request.query.title
        : request.header("x-file-name");

    try {
      const result = await deps.ingest({
        userId: session.user.id,
        pdf: new Uint8Array(body),
        title: sanitizeTitle(requestedTitle),
        fileSizeBytes: body.length,
      });
      response.status(201).json({
        document_id: result.documentId,
        title: result.title,
        page_count: result.pageCount,
        chunk_count: result.chunkCount,
        char_count: result.charCount,
        language: result.language,
      });
    } catch (error) {
      if (error instanceof ScannedDocumentError) {
        response.status(422).json({
          error: "scanned_pdf_unsupported",
          message:
            "No extractable text found; text-based PDFs are required (OCR is not supported yet)",
        });
        return;
      }
      if (error instanceof PdfExtractionError) {
        response.status(422).json({ error: "invalid_pdf" });
        return;
      }
      if (error instanceof EmbeddingError) {
        response.status(502).json({ error: "embedding_unavailable" });
        return;
      }
      response.status(500).json({ error: "Unable to index document" });
    }
  };

export const documentUploadRequestHandler: RequestHandler =
  createDocumentUploadRequestHandler({
    authenticate: async (headers) => {
      const session = await auth.api.getSession({
        headers: fromNodeHeaders(headers as Record<string, string>),
      });
      return session ? { user: { id: session.user.id } } : null;
    },
    ingest: (input) =>
      ingestDocument(
        { store: documentStore, extractPdf: extractPdfPages, embed: embedTexts },
        input,
      ),
    maxBytes: MAX_DOCUMENT_BYTES,
  });
