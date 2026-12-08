const MAX_TEXT_CHARS = 12_000;

export class ArticleExtractionError extends Error {
  readonly code = "ARTICLE_EXTRACTION_FAILED";

  constructor() {
    super("Could not extract enough readable article text from the URL.");
    this.name = "ArticleExtractionError";
  }
}

export function extractReadableArticleText(body: string): string {
  const readableText = body
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, "\"")
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim();

  if (readableText.length < 50) throw new ArticleExtractionError();
  return readableText.slice(0, MAX_TEXT_CHARS);
}
