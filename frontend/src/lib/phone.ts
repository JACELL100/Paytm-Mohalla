/** Indian mobile numbers: accepts "98765 43210", "+91-98765-43210", "09876543210". */
export function indianDigits(raw: string): string {
  let d = raw.replace(/\D/g, "");
  if (d.length > 10 && d.startsWith("91")) d = d.slice(2);
  d = d.replace(/^0+/, "");
  return d.slice(0, 10);
}

export function isValidIndianMobile(raw: string) {
  return /^[6-9]\d{9}$/.test(indianDigits(raw));
}

/** "9876543210" → "98765 43210" (for display while typing). */
export function formatIndian(raw: string) {
  const d = indianDigits(raw);
  return d.length > 5 ? `${d.slice(0, 5)} ${d.slice(5)}` : d;
}

export const toE164 = (raw: string) => `+91${indianDigits(raw)}`;

/** Any international number (for ops raw-number calls): Indian 10-digit or +<country><number>. */
export function normalizeAny(raw: string): string | null {
  const s = raw.trim();
  if (isValidIndianMobile(s) && !/^\+(?!91)/.test(s)) return toE164(s);
  const plus = s.replace(/[^\d+]/g, "");
  if (/^\+\d{10,15}$/.test(plus) && !plus.startsWith("+91")) return plus;
  return null;
}
