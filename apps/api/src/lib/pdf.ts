import { extractText, getDocumentProxy } from "unpdf";

export class PdfExtractionError extends Error {
  constructor(message = "Unable to read PDF") {
    super(message);
  }
}

export const extractPdfPages = async (data: Uint8Array): Promise<string[]> => {
  try {
    const pdf = await getDocumentProxy(data);
    const { text } = await extractText(pdf, { mergePages: false });
    const pages = Array.isArray(text) ? text : [text];
    return pages.map((page) => page.replace(/\u0000/g, "").trim());
  } catch (error) {
    if (error instanceof Error && error.name === "PdfExtractionError") {
      throw error;
    }
    throw new PdfExtractionError(
      error instanceof Error ? error.message : undefined,
    );
  }
};
