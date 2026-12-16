// ─────────────────────────────────────────────────────────────────────────────
// Admin key: a second way past sentiment-analysis's admin check, for maintenance run from outside a browser (a Claude
// Code session, a script). The request carries the header x-admin-key; it is compared with the function secret
// ADMIN_API_KEY. No key is accepted while that secret is unset or shorter than 32 characters. Compared in constant time;
// never logged. The signed-in admin path (ADMIN_EMAILS) is unchanged. Owner's request, Dec 2026.
// ─────────────────────────────────────────────────────────────────────────────

export const ADMIN_KEY_HEADER = 'x-admin-key';
export const ADMIN_KEY_MIN_LENGTH = 32;

/** True when `provided` (the request header) equals `expected` (ADMIN_API_KEY) and the secret is long enough. */
export function adminKeyMatches(provided: string | null | undefined, expected: string | null | undefined): boolean {
  const want = (expected ?? '').trim(), got = (provided ?? '').trim();
  if (want.length < ADMIN_KEY_MIN_LENGTH || !got) return false;
  const a = new TextEncoder().encode(got), b = new TextEncoder().encode(want);
  let diff = a.length ^ b.length;
  for (let i = 0; i < b.length; i++) diff |= (a[i] ?? 0) ^ b[i];
  return diff === 0;
}
