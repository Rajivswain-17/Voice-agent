const OPENAI_EMBEDDINGS_URL = "https://api.openai.com/v1/embeddings";

export const EMBEDDING_MODEL = "text-embedding-3-small";
export const EMBEDDING_DIMENSIONS = 1536;
const EMBEDDING_BATCH_SIZE = 64;

export class EmbeddingError extends Error {
  constructor(message = "Embedding provider request failed") {
    super(message);
  }
}

const embedBatch = async (
  texts: string[],
  apiKey: string,
): Promise<number[][]> => {
  let response: Response;
  try {
    response = await fetch(OPENAI_EMBEDDINGS_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: EMBEDDING_MODEL,
        input: texts,
        encoding_format: "float",
      }),
    });
  } catch (error) {
    throw new EmbeddingError(
      error instanceof Error ? error.message : undefined,
    );
  }

  if (!response.ok) {
    throw new EmbeddingError(
      `Embedding provider responded with status ${response.status}`,
    );
  }

  const payload = (await response.json()) as {
    data?: Array<{ index: number; embedding: number[] }>;
  };
  if (!payload.data || payload.data.length !== texts.length) {
    throw new EmbeddingError("Embedding provider returned an unexpected body");
  }

  return [...payload.data]
    .sort((a, b) => a.index - b.index)
    .map((item) => item.embedding);
};

export const embedTexts = async (
  texts: string[],
  apiKey: string = process.env.OPENAI_API_KEY ?? "",
): Promise<number[][]> => {
  if (!apiKey) {
    throw new EmbeddingError("OPENAI_API_KEY is not configured");
  }
  if (texts.length === 0) return [];

  const embeddings: number[][] = [];
  for (let start = 0; start < texts.length; start += EMBEDDING_BATCH_SIZE) {
    const batch = texts.slice(start, start + EMBEDDING_BATCH_SIZE);
    embeddings.push(...(await embedBatch(batch, apiKey)));
  }
  return embeddings;
};
