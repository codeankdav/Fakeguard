import { safeFetchText } from "../../lib/safe-fetch.ts";
import type { SearchResult } from "./types.ts";

// Fixed, documented NCBI public data endpoint. No user data is sent to it.
export const PERIODIC_TABLE_URL = "https://pubchem.ncbi.nlm.nih.gov/rest/pug/periodictable/JSON";

export function periodicTableCandidate(claim: string): SearchResult | undefined {
  if (!/\b(?:chemical symbol|element symbol|atomic symbol|atomic number|periodic table)\b/i.test(claim)) return undefined;
  return { url: PERIODIC_TABLE_URL, title: "PubChem periodic table of elements", publisher: "NIH / NCBI PubChem" };
}

export function selectPeriodicTableRows(body: string, claim: string): string {
  const data = JSON.parse(body) as { Table?: { Columns?: { Column?: unknown }; Row?: unknown } };
  const columns = data.Table?.Columns?.Column;
  const rows = data.Table?.Row;
  if (!Array.isArray(columns) || !Array.isArray(rows) || rows.length > 118) throw new Error("Invalid periodic table response.");
  const fields = ["Name", "Symbol", "AtomicNumber", "AtomicWeight"];
  const indices = fields.map(field => columns.indexOf(field));
  if (indices.some(index => index < 0)) throw new Error("Invalid periodic table columns.");
  const words = new Set(claim.toLowerCase().match(/\b[a-z]+\b/g) ?? []);
  const matches = rows.flatMap(row => {
    const cells = (row as { Cell?: unknown })?.Cell;
    if (!Array.isArray(cells) || indices.some(index => typeof cells[index] !== "string" || cells[index].length > 80)) return [];
    if (!words.has(cells[indices[0]].toLowerCase())) return [];
    return [fields.map((field, index) => `${field}: ${cells[indices[index]]}`).join("; ")];
  }).slice(0, 4);
  return matches.join("\n");
}

export async function fetchPeriodicTableEvidence(claim: string, signal?: AbortSignal) {
  const result = await safeFetchText(PERIODIC_TABLE_URL, {
    allowedContentTypes: ["application/json"], maxRedirects: 0, maxBytes: 128_000,
    timeoutMs: 5_000, signal, userAgent: "TrustShield/1.1 (+https://github.com/codeankdav/Fakeguard)",
  });
  return { url: result.url, contentType: "text/plain", body: selectPeriodicTableRows(result.body, claim) };
}
