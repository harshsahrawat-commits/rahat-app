/**
 * Contact validation — pure helpers shared between client forms (hero +
 * waitlist) and the server-side /api/waitlist route. Kept in `lib/` (not
 * `components/`) so it has no React dependency and is unit-testable.
 */

export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Lenient Indian phone: optionally +91 / 91 prefix, then 10 digits starting
// 6–9. Spaces and dashes are tolerated anywhere within the digit run.
export const PHONE_REGEX = /^(?:\+?91)?[\s-]?[6-9](?:[\s-]?\d){9}$/;

export type ContactClassification = "empty" | "invalid" | null;

/**
 * Returns null when the input is a valid email or Indian phone, otherwise
 * a microcopy key that maps to a calm error message in the form.
 */
export function classifyContact(raw: string): ContactClassification {
  const trimmed = raw.trim();
  if (!trimmed) return "empty";
  if (EMAIL_REGEX.test(trimmed)) return null;
  if (PHONE_REGEX.test(trimmed)) return null;
  return "invalid";
}

/**
 * Reduce a (validated) Indian phone to its bare 10-digit form so the same
 * number in different shapes — "+91 98765 43210", "98765-43210", "9876543210"
 * — collapses to one canonical value. Used before storing a waitlist contact so
 * a phone signup dedupes on the unique index (which `lower()` alone can't do for
 * digits). Strips every non-digit, then drops a leading country code so only the
 * last 10 digits remain.
 */
export function canonicalizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  return digits.length > 10 ? digits.slice(-10) : digits;
}
