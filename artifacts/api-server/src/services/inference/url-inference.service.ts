import { safeFetchText, type SafeFetchOptions } from "../../lib/safe-fetch.ts";
import {
  analyzeTextWithLLM,
  type NormalizedLLMAnalysis,
  type OpenAICompatibleClient,
} from "./text-inference.service.ts";
import { extractArticleDocument } from "./url-html-extraction.ts";

const FETCH_TIMEOUT_MS = 10_000;
const MAX_FETCH_BYTES = 2 * 1024 * 1024; // 2 MiB
const MAX_REDIRECTS = 3;

export async function extractArticleTextFromUrl(
  url: string,
  fetchOptions: SafeFetchOptions = {},
): Promise<string> {
  const { body } = await safeFetchText(url, {
    timeoutMs: FETCH_TIMEOUT_MS,
    maxBytes: MAX_FETCH_BYTES,
    maxRedirects: MAX_REDIRECTS,
    ...fetchOptions,
  });

  return extractArticleDocument(body, url).text;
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
  const { body } = await safeFetchText(url, {
    timeoutMs: FETCH_TIMEOUT_MS,
    maxBytes: MAX_FETCH_BYTES,
    maxRedirects: MAX_REDIRECTS,
    ...options.fetchOptions,
  });
  const document = extractArticleDocument(body, url);
  const analysis = await analyzeTextWithLLM(document.text, {
    url,
    title: options.title ?? document.title,
    client: options.client,
    signal: options.signal,
  });
  return { ...analysis, title: analysis.title ?? document.title };
}
