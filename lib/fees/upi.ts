/**
 * The UPI payment link a family's "Pay" QR carries (docs/fees.md, part 5).
 *
 * A school's own UPI QR is a picture of a `upi://pay` link holding its UPI
 * ID (pa), its name (pn) and, for a bank's merchant QR, a merchant code
 * (mc). Rahat keeps those fields (fees_set_pay_ways()), and for each payment
 * makes a new link from them, adding the amount (am, in rupees with paise),
 * the currency (cu, INR) and the note fees_pay_note() gives (tn), such as
 * NG4127-DEC, so the school finds the payment in its bank statement. The
 * same note is the transaction reference (tr) only for a merchant QR,
 * because apps can refuse tr on a personal UPI ID. Source: NPCI UPI Linking
 * Specification 1.6, checked 22 October 2026 (planning/fees/plan-21-dec.md).
 */

export type UpiPayee = {
  /** pa: the school's UPI ID, such as nextgen.school@okaxis. */
  upiId: string;
  /** pn: the name the payment goes to. */
  name: string;
  /** mc: a bank's merchant code; null for a personal UPI ID. */
  merchantCode: string | null;
};

/** Rupees with two places of paise, as am wants them: 7000 → "7000.00". */
export function upiAmount(rupees: number): string {
  return (Math.round(rupees * 100) / 100).toFixed(2);
}

/**
 * The link for one payment: the school's own fields, the amount and the
 * note. Each value is percent-encoded, so a name with spaces or a note such
 * as NG4127-OCT+DEC arrives as typed.
 */
export function upiPayLink(payee: UpiPayee, amount: number, note: string): string {
  const parts: [string, string][] = [
    ["pa", payee.upiId],
    ["pn", payee.name],
  ];
  if (payee.merchantCode) parts.push(["mc", payee.merchantCode], ["tr", note]);
  parts.push(["am", upiAmount(amount)], ["cu", "INR"], ["tn", note]);
  return `upi://pay?${parts.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&")}`;
}

/**
 * The school's own fields read from the link its UPI QR holds, so Accounts
 * uploads the QR picture once (lib/fees/read-qr.ts reads the picture) and
 * Rahat keeps the UPI ID, the name and any merchant code. Null when the
 * text is not a `upi://pay` link with a UPI ID: a bank's BharatQR code in
 * another format, say, whose fields Accounts then types. A merchant code of
 * 0000 is no merchant code, as fees_set_pay_ways() keeps it.
 */
/**
 * A UPI ID as fees_set_pay_ways() takes it (migration
 * 20261222120000_paying_fees_online.sql), so a QR Rahat reads is one the
 * school can save; supabase/rls.integration.test.ts compares the two.
 */
export const UPI_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,255}@[A-Za-z][A-Za-z0-9]{1,63}$/;

export function upiPayeeFrom(text: string): UpiPayee | null {
  const match = /^upi:\/\/pay\?(.*)$/i.exec(text.trim());
  if (!match) return null;
  const params = new URLSearchParams(match[1]);
  const upiId = (params.get("pa") ?? "").trim().toLowerCase();
  if (!UPI_ID_PATTERN.test(upiId)) return null;
  const name = (params.get("pn") ?? "").replace(/\s+/g, " ").trim();
  const code = (params.get("mc") ?? "").trim();
  return { upiId, name, merchantCode: /^\d{4}$/.test(code) && code !== "0000" ? code : null };
}
