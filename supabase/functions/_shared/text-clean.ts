// ─────────────────────────────────────────────────────────────────────────────
// Control characters out of extracted text. PDFs whose fonts store each letter in two bytes (Identity-H, e.g. ECB
// slide decks) come out of the PDF reader as "\u0000T\u0000h\u0000e…". Postgres refuses \u0000 in text and jsonb, and
// rows are written in batches, so one such document made its whole batch fail silently (Dec 2026: Lane's 25 May 2022
// slides, 763 NULs, kept 4 other ECB documents of that page out). Keeps \t \n \r and \f (PAGE_SEP, the page marker).
// ─────────────────────────────────────────────────────────────────────────────

const CONTROL = /[\u0000-\u0008\u000B\u000E-\u001F\u007F]/g;

export const stripControlChars = (s: string) => s.replace(CONTROL, '');
