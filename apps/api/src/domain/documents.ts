export const SUPPORTED_DOCUMENT_LANGUAGES = [
  "en-IN",
  "hi-IN",
  "or-IN",
  "ta-IN",
] as const;

export type DocumentLanguage = (typeof SUPPORTED_DOCUMENT_LANGUAGES)[number];

export const DEFAULT_CHUNK_SIZE = 1200;
export const DEFAULT_CHUNK_OVERLAP = 150;
export const SEARCH_DEFAULT_K = 4;
export const SEARCH_MAX_K = 10;

const SEPARATORS = ["\n\n", "\n", ". ", " ", ""];

export type SplitOptions = {
  chunkSize?: number;
  overlap?: number;
};

const trimOverlapSeed = (tail: string) => {
  const boundary = tail.lastIndexOf(" ");
  return boundary > 0 ? tail.slice(boundary + 1) : tail;
};

const hardSplit = (text: string, chunkSize: number, overlap: number) => {
  const chunks: string[] = [];
  const step = Math.max(1, chunkSize - overlap);
  for (let start = 0; start < text.length; start += step) {
    chunks.push(text.slice(start, start + chunkSize));
  }
  return chunks;
};

const mergePieces = (
  pieces: string[],
  glue: string,
  chunkSize: number,
  overlap: number,
) => {
  const chunks: string[] = [];
  let current = "";
  for (const piece of pieces) {
    if (!piece) continue;
    if (current && current.length + glue.length + piece.length > chunkSize) {
      chunks.push(current.trim());
      const seed = overlap > 0 ? trimOverlapSeed(current.slice(-overlap)) : "";
      current = seed ? `${seed}${glue}${piece}` : piece;
    } else {
      current = current ? `${current}${glue}${piece}` : piece;
    }
    while (current.length > chunkSize) {
      chunks.push(current.slice(0, chunkSize).trim());
      current = trimOverlapSeed(
        overlap > 0 ? current.slice(chunkSize - overlap) : current.slice(chunkSize),
      );
    }
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks;
};

export const splitText = (text: string, options?: SplitOptions): string[] => {
  const chunkSize = options?.chunkSize ?? DEFAULT_CHUNK_SIZE;
  const overlap = Math.min(
    Math.max(options?.overlap ?? DEFAULT_CHUNK_OVERLAP, 0),
    Math.floor(chunkSize / 2),
  );
  const normalized = text
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+/g, " ")
    .trim();
  if (!normalized) return [];
  if (normalized.length <= chunkSize) return [normalized];

  const separatorIndex = SEPARATORS.findIndex(
    (separator) => separator !== "" && normalized.includes(separator),
  );
  if (separatorIndex === -1) {
    return hardSplit(normalized, chunkSize, overlap);
  }

  const separator = SEPARATORS[separatorIndex];
  return mergePieces(normalized.split(separator), separator, chunkSize, overlap);
};

const SCRIPT_RANGES: ReadonlyArray<{
  language: DocumentLanguage;
  pattern: RegExp;
}> = [
  { language: "hi-IN", pattern: /[\u0900-\u097F]/g },
  { language: "or-IN", pattern: /[\u0B00-\u0B7F]/g },
  { language: "ta-IN", pattern: /[\u0B80-\u0BFF]/g },
];

export const detectIndicScript = (text: string): DocumentLanguage => {
  const candidates: Array<{ language: DocumentLanguage; count: number }> = [];
  for (const { language, pattern } of SCRIPT_RANGES) {
    const count = (text.match(pattern) ?? []).length;
    if (count > 0) candidates.push({ language, count });
  }
  if (candidates.length === 0) return "en-IN";
  return candidates.sort((a, b) => b.count - a.count)[0].language;
};

export type ParsedSearchArguments = {
  query: string;
  k: number;
};

export const parseSearchToolArguments = (
  args: Record<string, unknown>,
): ParsedSearchArguments | undefined => {
  const query = typeof args.query === "string" ? args.query.trim() : "";
  if (!query || query.length > 2000) return undefined;

  const requested = Number(args.k ?? SEARCH_DEFAULT_K);
  const k = Number.isFinite(requested)
    ? Math.min(SEARCH_MAX_K, Math.max(1, Math.floor(requested)))
    : SEARCH_DEFAULT_K;
  return { query, k };
};

export type RetrievedChunk = {
  content: string;
  page: number;
  score: number;
};

export const formatChunksAsContext = (chunks: RetrievedChunk[]): string =>
  chunks
    .map(
      (chunk, index) => `[${index + 1}] (page ${chunk.page}) ${chunk.content}`,
    )
    .join("\n\n");
