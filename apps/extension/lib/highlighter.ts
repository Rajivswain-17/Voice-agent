export type HighlightImportance = "high" | "medium" | "low";

export type HighlightRequestItem = {
  text: string;
  importance: HighlightImportance;
};

export type HighlightItem = {
  id: string;
  text: string;
  importance: HighlightImportance;
  preview: string;
};

export const HIGHLIGHT_EVENT = "vani:highlights";

export const HIGHLIGHT_COLORS: Record<HighlightImportance, string> = {
  high: "#d1001c",
  medium: "#4a0100",
  low: "#36013f",
};

const MARK_TAG = "MARK";
const HL_ATTR = "data-vani-hl";
const HL_CLASS_PREFIX = "vani-hl-";
const PREVIEW_LENGTH = 120;
const MIN_OVERLAP = 0.7;

let counter = 0;
const highlights = new Map<string, HTMLElement>();

const normalize = (value: string) =>
  value.toLowerCase().replace(/\s+/g, " ").trim();

const tokens = (value: string) =>
  normalize(value).split(" ").filter(Boolean);

const overlapScore = (query: string, candidate: string) => {
  const queryTokens = new Set(tokens(query));
  if (queryTokens.size === 0) return 0;
  const candidateTokens = new Set(tokens(candidate));
  let hits = 0;
  for (const token of queryTokens) {
    if (candidateTokens.has(token)) hits += 1;
  }
  return hits / queryTokens.size;
};

const isVisible = (element: Element | null) => {
  if (!element || !(element instanceof HTMLElement)) return false;
  const rect = element.getBoundingClientRect();
  const style = getComputedStyle(element);
  return (
    rect.width > 0 &&
    rect.height > 0 &&
    style.visibility !== "hidden" &&
    style.display !== "none"
  );
};

const NON_CONTENT_SELECTOR =
  "input, textarea, [contenteditable], [contenteditable='true'], script, style, pre, code, .cm-editor, .monaco-editor";

const isNonContent = (element: Element | null) => {
  if (!element) return false;
  if (element.closest(NON_CONTENT_SELECTOR)) return true;
  const tag = element.tagName.toLowerCase();
  return tag === "script" || tag === "style";
};

const candidateBlocks = () => {
  const selector = "article p, main p, article li, main li, h1, h2, h3, [role='article'] p";
  const nodes = Array.from(document.querySelectorAll(selector));
  const withFallback =
    nodes.length > 0 ? nodes : Array.from(document.querySelectorAll("p"));
  return withFallback
    .filter((element) => !isNonContent(element))
    .filter(isVisible)
    .slice(0, 120);
};

const splitSentences = (text: string) =>
  text
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length >= 20);

const bestSentenceForQuery = (blockText: string, query: string): string | null => {
  const normalizedQuery = normalize(query);
  const sentences = splitSentences(blockText);
  if (sentences.length === 0) return null;
  for (const sentence of sentences) {
    if (normalize(sentence).includes(normalizedQuery)) return sentence;
  }
  let best: { sentence: string; score: number } | null = null;
  for (const sentence of sentences) {
    const score = overlapScore(query, sentence);
    if (score >= MIN_OVERLAP && (!best || score > best.score)) {
      best = { sentence, score };
    }
  }
  return best?.sentence ?? null;
};

const rangeForSubstringInBlock = (block: Element, sentence: string): Range | null => {
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  const anchor = sentence.slice(0, 40).toLowerCase();
  let node: Text | null;
  while ((node = walker.nextNode() as Text | null)) {
    const text = node.textContent ?? "";
    if (!text.trim()) continue;
    const lowerText = text.toLowerCase();
    const anchorIndex = lowerText.indexOf(anchor);
    if (anchorIndex >= 0) {
      const startIndex = anchorIndex;
      const endIndex = Math.min(text.length, startIndex + sentence.length);
      if (endIndex > startIndex) {
        const range = document.createRange();
        range.setStart(node, startIndex);
        range.setEnd(node, endIndex);
        return range;
      }
    }
    const sentenceLower = sentence.toLowerCase();
    const fullIndex = lowerText.indexOf(sentenceLower.slice(0, Math.min(60, sentenceLower.length)));
    if (fullIndex >= 0) {
      const startIndex = fullIndex;
      const endIndex = Math.min(text.length, startIndex + sentence.length);
      const range = document.createRange();
      range.setStart(node, startIndex);
      range.setEnd(node, endIndex);
      return range;
    }
  }
  return null;
};

const rangeForSubstringInNode = (node: Text, query: string): Range | null => {
  const text = node.textContent ?? "";
  const normalizedQuery = normalize(query);
  const lowerText = text.toLowerCase();
  const sentences = splitSentences(text);
  for (const sentence of sentences) {
    if (normalize(sentence).includes(normalizedQuery)) {
      const startIndex = lowerText.indexOf(sentence.slice(0, 40).toLowerCase());
      if (startIndex >= 0) {
        const range = document.createRange();
        range.setStart(node, startIndex);
        range.setEnd(node, Math.min(text.length, startIndex + sentence.length));
        return range;
      }
    }
  }
  let best: { startIndex: number; endIndex: number; score: number } | null = null;
  for (const sentence of sentences) {
    const score = overlapScore(query, sentence);
    if (score < MIN_OVERLAP) continue;
    const startIndex = lowerText.indexOf(sentence.slice(0, 40).toLowerCase());
    if (startIndex < 0) continue;
    const endIndex = Math.min(text.length, startIndex + sentence.length);
    if (!best || score > best.score) best = { startIndex, endIndex, score };
  }
  if (best) {
    const range = document.createRange();
    range.setStart(node, best.startIndex);
    range.setEnd(node, best.endIndex);
    return range;
  }
  const queryHead = normalize(query).slice(0, 60).toLowerCase();
  const startIndex = lowerText.indexOf(queryHead);
  if (startIndex >= 0) {
    const range = document.createRange();
    range.setStart(node, startIndex);
    range.setEnd(node, Math.min(text.length, startIndex + query.length));
    return range;
  }
  return null;
};

const findBestRange = (query: string): Range | null => {
  const normalizedQuery = normalize(query);
  if (normalizedQuery.length < 10) return null;
  let best: { range: Range; score: number } | null = null;

  for (const block of candidateBlocks()) {
    const blockText = block.textContent ?? "";
    const sentence = bestSentenceForQuery(blockText, query);
    if (!sentence) continue;
    const score = normalize(blockText).includes(normalizedQuery)
      ? 1
      : overlapScore(query, sentence);
    const range = rangeForSubstringInBlock(block, sentence);
    if (range && (!best || score > best.score)) {
      best = { range, score };
      if (score === 1) break;
    }
  }

  if (best) return best.range;

  const walker = document.createTreeWalker(
    document.body,
    NodeFilter.SHOW_TEXT,
    {
      acceptNode: (node) => {
        const text = node.textContent ?? "";
        if (text.trim().length < 40) return NodeFilter.FILTER_REJECT;
        const parent = node.parentElement;
        if (!parent || !isVisible(parent)) return NodeFilter.FILTER_REJECT;
        if (isNonContent(parent)) return NodeFilter.FILTER_REJECT;
        if (parent.closest(`[${HL_ATTR}]`)) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    },
  );

  let node: Text | null;
  while ((node = walker.nextNode() as Text | null)) {
    const range = rangeForSubstringInNode(node, query);
    if (range) {
      const text = node.textContent ?? "";
      const score = normalize(text).includes(normalizedQuery)
        ? 1
        : overlapScore(query, text);
      if (score === 1) return range;
      if (!best || score > best.score) best = { range, score };
    }
  }

  return best?.range ?? null;
};

const nextId = () => {
  counter += 1;
  return `vani-hl-${counter}`;
};

const toPreview = (text: string) =>
  text.replace(/\s+/g, " ").trim().slice(0, PREVIEW_LENGTH);

const scrollBehavior = (): ScrollBehavior =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ? "auto"
    : "smooth";

export const getHighlights = (): HighlightItem[] =>
  Array.from(highlights.entries()).map(([id, element]) => {
    const text = element.textContent ?? "";
    const importance =
      (element.getAttribute("data-vani-importance") as HighlightImportance) ??
      "medium";
    return { id, text, importance, preview: toPreview(text) };
  });

export const clearAllHighlights = (): { ok: true; cleared: number } => {
  const known = new Set(highlights.values());
  const stray = Array.from(document.querySelectorAll(`mark[${HL_ATTR}]`)).filter(
    (element): element is HTMLElement =>
      element instanceof HTMLElement && !known.has(element),
  );
  for (const element of stray) {
    counter += 1;
    highlights.set(
      element.getAttribute(HL_ATTR) ?? `vani-hl-stray-${counter}`,
      element,
    );
  }
  const cleared = highlights.size;
  for (const element of highlights.values()) {
    const parent = element.parentNode;
    if (!parent) continue;
    while (element.firstChild) {
      parent.insertBefore(element.firstChild, element);
    }
    parent.removeChild(element);
  }
  highlights.clear();
  window.dispatchEvent(new CustomEvent(HIGHLIGHT_EVENT, { detail: [] }));
  return { ok: true, cleared };
};

export const scrollToHighlight = (
  id: string,
): { ok: true } | { error: string } => {
  const element = highlights.get(id);
  if (!element || !element.isConnected) {
    highlights.delete(id);
    return { error: "Highlight not found. It may have been cleared." };
  }
  element.scrollIntoView({ behavior: scrollBehavior(), block: "center" });
  return { ok: true };
};

export const applyHighlights = (
  requests: HighlightRequestItem[],
): HighlightItem[] => {
  clearAllHighlights();
  const items: HighlightItem[] = [];
  const limited = requests.filter((item) => item.text.trim().length > 0).slice(0, 4);

  for (const request of limited) {
    const range = findBestRange(request.text);
    if (!range) continue;
    const id = nextId();
    const mark = document.createElement(MARK_TAG.toLowerCase());
    mark.setAttribute(HL_ATTR, id);
    mark.setAttribute("data-vani-importance", request.importance);
    mark.className = `${HL_CLASS_PREFIX}${request.importance}`;
    mark.style.backgroundColor = HIGHLIGHT_COLORS[request.importance];
    mark.style.borderRadius = "4px";
    mark.style.color = "#ffffff";
    mark.style.fontWeight = "600";
    mark.style.padding = "2px 4px";
    try {
      range.surroundContents(mark);
    } catch {
      continue;
    }
    highlights.set(id, mark);
    const text = mark.textContent ?? request.text;
    items.push({ id, text, importance: request.importance, preview: toPreview(text) });
  }

  const firstHigh = items.find((item) => item.importance === "high") ?? items[0];
  if (firstHigh) {
    const element = highlights.get(firstHigh.id);
    element?.scrollIntoView({ behavior: scrollBehavior(), block: "center" });
  }

  window.dispatchEvent(new CustomEvent(HIGHLIGHT_EVENT, { detail: items }));
  return items;
};

const STOPWORDS = new Set(
  "what is the a an on this page highlight main part me for to of and or in that with show tell give".split(" "),
);

const queryKeywords = (query: string) =>
  tokens(query).filter((token) => !STOPWORDS.has(token) && token.length > 2);

export const autoHighlightForQuery = (query: string): HighlightItem[] => {
  const keywords = queryKeywords(query);
  const scored: { sentence: string; score: number; position: number }[] = [];
  let position = 0;
  for (const block of candidateBlocks()) {
    for (const sentence of splitSentences(block.textContent ?? "")) {
      const score =
        keywords.length > 0
          ? overlapScore(keywords.join(" "), sentence)
          : 0;
      scored.push({ sentence, score, position: position++ });
    }
  }
  if (scored.length === 0) return [];
  const ranked = [...scored].sort(
    (a, b) => b.score - a.score || a.position - b.position,
  );
  const hasSignal = ranked[0] && ranked[0].score > 0;
  const picked = (hasSignal ? ranked : scored).slice(0, 4);
  if (picked.length < 2 && scored.length >= 2) {
    picked.push(...scored.slice(picked.length, 2));
  }
  const importances: HighlightImportance[] = ["high", "medium", "low", "low"];
  return applyHighlights(
    picked.map((item, index) => ({
      text: item.sentence,
      importance: importances[index] ?? "low",
    })),
  );
};
