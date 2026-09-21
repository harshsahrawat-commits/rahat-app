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

/**
 * An Indian mobile as Supabase Auth wants it for phone sign-in: E.164, "+91"
 * and ten digits. Null for anything that is not one, so a typo is caught on the
 * page and never reaches a provider that charges per message. The app's other
 * canonical form, the bare ten digits above, is for storing and de-duplicating;
 * this one is for signing in, and `formatIndianMobile` turns it back into
 * something a person recognises.
 */
export function toE164India(raw: string): string | null {
  const trimmed = raw.trim();
  // A leading 0 is how a mobile is often written and dialled within India.
  const candidate = /^0[6-9]/.test(trimmed) ? trimmed.slice(1) : trimmed;
  if (!PHONE_REGEX.test(candidate)) return null;
  return `+91${canonicalizePhone(candidate)}`;
}

/** "+919800000001" (or Auth's "919800000001") → "+91 98000 00001". Anything else is returned as it came. */
export function formatIndianMobile(value: string): string {
  const match = /^\+?91([6-9]\d{4})(\d{5})$/.exec(value);
  return match ? `+91 ${match[1]} ${match[2]}` : value;
}
