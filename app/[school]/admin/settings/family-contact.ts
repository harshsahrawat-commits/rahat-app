/**
 * The check on whom families ask about their child's data (docs/parents-consent.md):
 * the card runs it so a mistake shows at once, in place, and the server action
 * runs it again before writing. The shapes are the ones the table's own CHECKs
 * hold (migration 20261225030000), and supabase/rls.integration.test.ts puts the same
 * examples to both.
 */

export type FamilyContactInput = { staffId: string; phone: string; email: string };

export type FamilyContactCheck =
  | { ok: true; value: { staffId: string; phone: string | null; email: string | null } }
  | { ok: false; field: "staff" | "phone" | "email"; problem: "staffMissing" | "noReach" | "phoneWrong" | "emailWrong" };

const PHONE = /^[0-9+][0-9 -]{5,19}$/;
const EMAIL = /^[^@\s]+@[^@\s]+[.][^@\s]+$/;
const EMAIL_MAX = 254;

export function checkFamilyContact(input: FamilyContactInput): FamilyContactCheck {
  const staffId = String(input?.staffId ?? "").trim();
  const phone = String(input?.phone ?? "").trim();
  const email = String(input?.email ?? "").trim();
  if (!staffId) return { ok: false, field: "staff", problem: "staffMissing" };
  if (!phone && !email) return { ok: false, field: "phone", problem: "noReach" };
  if (phone && !PHONE.test(phone)) return { ok: false, field: "phone", problem: "phoneWrong" };
  if (email && (email.length > EMAIL_MAX || !EMAIL.test(email))) return { ok: false, field: "email", problem: "emailWrong" };
  return { ok: true, value: { staffId, phone: phone || null, email: email || null } };
}
