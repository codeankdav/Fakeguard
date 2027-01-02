import { load, type CheerioAPI } from "cheerio";

export const MAX_TEXT_CHARS = 12_000;
export type ArticleExtractionErrorCode = "ARTICLE_EXTRACTION_FAILED" | "HOMEPAGE_NOT_ARTICLE" | "SECTION_LISTING_NOT_ARTICLE" | "LOGIN_REQUIRED" | "PAYWALL_OR_CONSENT" | "INSUFFICIENT_ARTICLE_CONTENT";
export interface ArticleDocument { text: string; title?: string; publisher?: string; author?: string; publishedAt?: string; canonicalUrl?: string; contentType: "article"; paragraphCount: number; }
export class ArticleExtractionError extends Error { readonly code: ArticleExtractionErrorCode; constructor(code: ArticleExtractionErrorCode, message: string) { super(message); this.name = "ArticleExtractionError"; this.code = code; } }
const REJECTION_PATTERNS = [/sign\s+(?:in|up)|log\s+in\s+to\s+(?:continue|read)/i, /subscribe\s+to\s+(?:continue|read)|subscription\s+required/i, /accept\s+(?:all\s+)?cookies|cookie\s+consent/i, /enable\s+javascript\s+to\s+(?:continue|read)/i];
function cleanText(value: string): string { return value.replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim(); }
function metadata($: CheerioAPI, selector: string): string | undefined { const value = $(selector).first().attr("content") ?? $(selector).first().text(); return value ? cleanText(value) : undefined; }
function removeNonContent($: CheerioAPI): void { $("script, style, noscript, template, nav, header, footer, aside, form, dialog, iframe, svg").remove(); $("[hidden], [aria-hidden='true'], [style*='display:none'], [style*='visibility:hidden']").remove(); $("[class*='advert'], [class*='sponsor'], [id*='advert'], [id*='sponsor'], [class*='cookie'], [id*='cookie']").remove(); }
function candidateScore($: CheerioAPI, element: any): number { const node = $(element); const paragraphs = node.find("p").filter((_index, p) => cleanText($(p).text()).length >= 40).length; return Math.min(cleanText(node.text()).length, 20_000) + paragraphs * 1_000 - node.find("a").length * 100; }
export function pathnameLooksLikeHomepage(url?: string): boolean { if (!url) return false; try { const path = new URL(url).pathname.replace(/\/+$/, ""); return path === "" || /^\/(home|index)(?:\.[a-z]+)?$/i.test(path); } catch { return false; } }
export function extractArticleDocument(body: string, sourceUrl?: string, maxChars = MAX_TEXT_CHARS): ArticleDocument {
  if (!body || body.trim().length < 50) throw new ArticleExtractionError("ARTICLE_EXTRACTION_FAILED", "The page did not contain readable HTML.");
  const $ = load(body); const title = metadata($, "meta[property='og:title']") ?? metadata($, "h1") ?? metadata($, "title");
  const declaredArticle = $("meta[property='og:type']").attr("content")?.toLowerCase() === "article";
  removeNonContent($);
  const rawText = cleanText($("body").text());
  if (pathnameLooksLikeHomepage(sourceUrl)) throw new ArticleExtractionError("HOMEPAGE_NOT_ARTICLE", "This URL is a homepage. Open an individual article before analyzing it.");
  const primary = "article, [itemprop='articleBody'], main, [role='main'], .article-body, .story-body, .story-content, .entry-content, .post-content";
  const declaredContainers = declaredArticle ? ", [class*='-article'], [class*='-richtext'], [id$='_content'], #content" : "";
  const best = $(primary + declaredContainers).toArray().map((element) => ({ element, score: candidateScore($, element) + ($(element).is("article, [itemprop='articleBody'], .article-body, .story-body, .story-content, .entry-content, .post-content") ? 2000 : 0) })).sort((a, b) => b.score - a.score)[0]?.element
    ?? ($("body p").length >= 2 && $("body a").length <= 20 ? $("body")[0] : undefined);
  const paragraphs = best ? $(best).find("p").toArray().map((p) => cleanText($(p).text())).filter((text) => text.length >= 25) : [];
  const text = paragraphs.length ? paragraphs.join("\n\n") : cleanText(best ? $(best).text() : "");
  const links = best ? $(best).find("a").length : $("a").length; const headings = best ? $(best).find("h1, h2, h3").length : $("h1, h2, h3").length;
  if (links > 20 && headings >= 4 && paragraphs.length < 5) throw new ArticleExtractionError("SECTION_LISTING_NOT_ARTICLE", "This page appears to be a section or story listing. Open an individual article before analyzing it.");
  const shortPublicArticle = Boolean(best && title && paragraphs.length >= 1 && text.length >= 150 && links <= 12 && !REJECTION_PATTERNS.some(pattern => pattern.test(rawText)));
  if (!best || (!shortPublicArticle && (text.length < 300 || paragraphs.length < 2))) {
    if (REJECTION_PATTERNS.some((pattern) => pattern.test(rawText))) throw new ArticleExtractionError("PAYWALL_OR_CONSENT", "This page requires sign-in, consent, or a subscription before its article can be read.");
    throw new ArticleExtractionError("INSUFFICIENT_ARTICLE_CONTENT", "The page did not contain enough readable article content to analyze.");
  }
  return { text: text.slice(0, Math.min(200_000, maxChars)), title, publisher: metadata($, "meta[property='og:site_name']") ?? metadata($, "meta[name='application-name']"), author: metadata($, "meta[name='author']") ?? metadata($, "[rel='author']"), publishedAt: metadata($, "meta[property='article:published_time']") ?? metadata($, "time[datetime]"), canonicalUrl: metadata($, "link[rel='canonical']"), contentType: "article", paragraphCount: paragraphs.length };
}
export function extractReadableArticleText(body: string, sourceUrl?: string, maxChars = MAX_TEXT_CHARS): string { return extractArticleDocument(body, sourceUrl, maxChars).text; }

// Institutional reference documents can have extensive in-page navigation. This
// extraction is only used for explicitly registered references, never submitted URLs.
export function extractInstitutionalReferenceText(body:string, sourceUrl:string): string {
  try { return extractReadableArticleText(body,sourceUrl,200_000); }
  catch (error) {
    if (!(error instanceof ArticleExtractionError) || error.code !== 'SECTION_LISTING_NOT_ARTICLE') throw error;
    const $ = load(body);
    removeNonContent($);
    const host = new URL(sourceUrl).hostname;
    const selector = host === 'www.nwf.org' ? '.animal-guide-feature' : host === 'www.un.org' ? '.field-name-body' : 'main, [role="main"], article';
    const main = $(selector).toArray().sort((a,b)=>candidateScore($,b)-candidateScore($,a))[0];
    if (!main || REJECTION_PATTERNS.some(pattern=>pattern.test(cleanText($(main).text())))) throw error;
    const paragraphs = $(main).find('p').toArray().map(node=>cleanText($(node).text())).filter(text=>text.length>=40);
    const text = paragraphs.join('\n\n');
    if (paragraphs.length<2 || text.length<300) throw error;
    return text.slice(0,200_000);
  }
}
