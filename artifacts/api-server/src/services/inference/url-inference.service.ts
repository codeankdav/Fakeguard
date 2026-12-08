import { safeFetchText, type SafeFetchOptions } from "../../lib/safe-fetch.ts";
import {
  analyzeTextWithLLM,
  type NormalizedLLMAnalysis,
  type OpenAICompatibleClient,
} from "./text-inference.service.ts";
import { extractReadableArticleText } from "./url-html-extraction.ts";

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

  return extractReadableArticleText(body);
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
  const extractedText = await extractArticleTextFromUrl(url, options.fetchOptions);
  return analyzeTextWithLLM(extractedText, {
    url,
    title: options.title,
    client: options.client,
    signal: options.signal,
  });
}
