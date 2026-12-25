/**
 * The hospital name is typed by a stranger and goes into emails to donors, so it must not carry a link, an address or a phone number.
 * Returns null when it does. "Dr.Reddy" becomes "Dr. Reddy", which also stops mail apps from turning "example.com" into a link.
 */
export function plainName(raw: string): string | null {
  const s = raw.normalize("NFKC").replace(/[\p{C}\s]+/gu, " ").trim();
  if (/[@<>]|\/\/|www\.|https?:/i.test(s) || /\p{Nd}(?:[\s().+-]*\p{Nd}){6,}/u.test(s)) return null;
  return s.replace(/[.。](?=[\p{L}\p{N}-]{2,})/gu, ". ").replace(/ {2,}/g, " ");
}
