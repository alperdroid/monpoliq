// ─────────────────────────────────────────────────────────────────────────────
// One key per document address, for the scrape's duplicate checks (dedupKey, commGroupKey, the backfills' stored
// set): scheme, www, duplicate slashes, language segments and the query are dropped, so the English and German copy of
// one page, or one page reached by two links, read as one document.
// The query is kept where it is what names the document: Eurostat's releases differ only in ?code=… (ec.europa.eu/
// eurostat/product?code=2-07122026-ap). Without it every release of a day read as one, the scrape kept the first and
// dropped the rest of that day (Dec 2026: no euro-area GDP stored since June; it shares its day with other releases).
// ─────────────────────────────────────────────────────────────────────────────

export function canonicalUrl(url: string): string {
  if (!url) return '';
  const code = url.match(/[?&]code=([^&#]+)/i)?.[1];
  let u = url.toLowerCase().replace(/^https?:\/\//, '').replace(/\/+$/, '');
  u = u.replace(/^www\./, '');
  // Collapse duplicate slashes (e.g. ecb.europa.eu//press → ecb.europa.eu/press)
  u = u.replace(/([^:])\/{2,}/g, '$1/');
  // Strip query/fragment
  u = u.split('?')[0].split('#')[0];
  // Language path segments → __lang__
  u = u.replace(/\/(en|de|fr|es|it|nl|pt)\//g, '/__lang__/');
  // Bundesbank German↔English path equivalents
  u = u
    .replace(/\/presse\/reden\//g, '/press/speeches/')
    .replace(/\/presse\/interviews\//g, '/press/interviews/')
    .replace(/\/presse\/gastbeitraege\//g, '/press/contributions/')
    .replace(/\/presse\//g, '/press/');
  // Bundesbank trailing numeric IDs differ between DE/EN — strip them
  u = u.replace(/-\d{4,}$/, '');
  u = u.replace(/\.(en|de|fr|es|it|nl|pt)\.(html?|pdf)$/i, '.$2');
  // the document's own code (Eurostat releases), kept
  if (code) u += `?code=${code.toLowerCase()}`;
  return u;
}
