import { safeFetchText, type SafeFetchOptions } from "../../lib/safe-fetch.ts";
import {
  analyzeTextWithLLM,
  type NormalizedLLMAnalysis,
  type OpenAICompatibleClient,
} from "./text-inference.service.ts";
import { ArticleExtractionError, extractArticleDocument, pathnameLooksLikeHomepage } from "./url-html-extraction.ts";

const FETCH_TIMEOUT_MS = 10_000;
const MAX_FETCH_BYTES = 2 * 1024 * 1024; // 2 MiB
const MAX_REDIRECTS = 3;

function extractSourceText(body: string, contentType: string, url: string): { text: string; title?: string } {
  if (contentType === "text/plain") {
    const text = body.trim();
    if (text.length < 50) throw new ArticleExtractionError("INSUFFICIENT_ARTICLE_CONTENT", "The URL did not contain enough readable text to analyze.");
    return { text: text.slice(0, 12_000) };
  }
  const document = extractArticleDocument(body, url);
  return { text: document.text, title: document.title };
}

export async function extractArticleSourceFromUrl(
  url: string,
  fetchOptions: SafeFetchOptions = {},
): Promise<{text: string; title?: string; finalUrl: string}> {
  if (pathnameLooksLikeHomepage(url)) throw new ArticleExtractionError("HOMEPAGE_NOT_ARTICLE", "This URL is a homepage. Open an individual article before analyzing it.");
  const { body, contentType, url: finalUrl } = await safeFetchText(url, {
    timeoutMs: FETCH_TIMEOUT_MS,
    maxBytes: MAX_FETCH_BYTES,
    maxRedirects: MAX_REDIRECTS,
    userAgent: "TrustShield/1.1 (+https://github.com/codeankdav/Fakeguard)",
    ...fetchOptions,
  });

  return { ...extractSourceText(body, contentType, finalUrl), finalUrl };
}

export async function extractArticleTextFromUrl(url: string, fetchOptions: SafeFetchOptions = {}): Promise<string> {
  return (await extractArticleSourceFromUrl(url, fetchOptions)).text;
}

export async function analyzeUrlWithLLM(
  url: string,
  options: {
    title?: string;
    fetchOptions?: SafeFetchOptions;
    client?: OpenAICompatibleClient;
    signal?: AbortSignal;
  } = {},
): Promise<NormalizedLLMAnalysis> {
  if (pathnameLooksLikeHomepage(url)) throw new ArticleExtractionError("HOMEPAGE_NOT_ARTICLE", "This URL is a homepage. Open an individual article before analyzing it.");
  const { body, contentType, url: finalUrl } = await safeFetchText(url, {
    timeoutMs: FETCH_TIMEOUT_MS,
    maxBytes: MAX_FETCH_BYTES,
    maxRedirects: MAX_REDIRECTS,
    userAgent: "TrustShield/1.1 (+https://github.com/codeankdav/Fakeguard)",
    ...options.fetchOptions,
  });
  const source = extractSourceText(body, contentType, finalUrl);
  const analysis = await analyzeTextWithLLM(source.text, {
    url,
    title: options.title ?? source.title,
    client: options.client,
    signal: options.signal,
  });
  return { ...analysis, title: analysis.title ?? source.title };
}
