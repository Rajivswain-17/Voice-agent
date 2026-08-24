const SARVAM_TRANSLATE_URL = "https://api.sarvam.ai/translate";

export type TranslateInput = {
  text: string;
  sourceLanguage: string;
  targetLanguage: string;
};

export const translateQuery = async (
  input: TranslateInput,
  apiKey: string = process.env.SARVAM_API_KEY ?? "",
): Promise<string | undefined> => {
  if (!apiKey) return undefined;

  try {
    const response = await fetch(SARVAM_TRANSLATE_URL, {
      method: "POST",
      headers: {
        "api-subscription-key": apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        input: input.text,
        source_language_code: input.sourceLanguage,
        target_language_code: input.targetLanguage,
        model: "mayura:latest",
      }),
    });
    if (!response.ok) return undefined;

    const payload = (await response.json()) as {
      translated_text?: unknown;
    };
    const translated =
      typeof payload.translated_text === "string"
        ? payload.translated_text.trim()
        : "";
    return translated || undefined;
  } catch {
    return undefined;
  }
};
