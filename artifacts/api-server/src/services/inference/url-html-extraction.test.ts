import test from "node:test";
import assert from "node:assert/strict";
import { ArticleExtractionError, extractReadableArticleText } from "./url-html-extraction.ts";

test("extracts readable article text and bounds it to the inference limit", () => {
  const extracted = extractReadableArticleText(
    "<html><script>ignore this</script><body><p>NASA reports sustained changes in the climate system, measured across multiple independent observations.</p></body></html>",
  );
  assert.match(extracted, /NASA reports sustained changes/);
  assert.doesNotMatch(extracted, /ignore this/);
  assert.equal(extractReadableArticleText(`<p>${"a".repeat(12_100)}</p>`).length, 12_000);
});

test("distinguishes successful retrieval from HTML that has too little readable content", () => {
  assert.throws(
    () => extractReadableArticleText("<html><script>non-article payload</script></html>"),
    (err: any) =>
      err instanceof ArticleExtractionError && err.code === "ARTICLE_EXTRACTION_FAILED",
  );
});
