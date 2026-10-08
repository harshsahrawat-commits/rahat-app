/**
 * An application's private code (docs/admissions.md, step 18): with the
 * reference, it opens the family's own status page. References are public
 * since the lists went up (step 17), so the code is the secret. Rahat's
 * server makes it, shows it once and emails it; the database keeps only a
 * hash of the reference and the code (admission_access, migration
 * 20261008140000), so nobody can read a code back, the school included.
 *
 * Eight characters from 31 that can't be mistaken for each other (no I, L, O,
 * 0 or 1), written XXXX-XXXX: about 850 billion codes, against a few tries a
 * minute from any one address.
 */

import { createHash, randomInt } from "node:crypto";

const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

/** A new code, such as "K7QM-2XDP". */
export function newAccessCode(): string {
  const chars = Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]!);
  return `${chars.slice(0, 4).join("")}-${chars.slice(4).join("")}`;
}

/** What a family typed, as the code is kept: capitals, no spaces or dashes; null when it can't be a code. */
export function readAccessCode(typed: string): string | null {
  const plain = typed.toUpperCase().replace(/[\s-]+/g, "");
  return /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/.test(plain) ? plain : null;
}

/** A reference as it is kept, such as "ADM-7F3A-91C2"; null when it can't be one. */
export function readReference(typed: string): string | null {
  const plain = typed.toUpperCase().replace(/\s+/g, "").replace(/^ADM-?/, "").replace(/-/g, "");
  return /^[0-9A-F]{8}$/.test(plain) ? `ADM-${plain.slice(0, 4)}-${plain.slice(4)}` : null;
}

/** The hash the database keeps and compares: sha-256 of the reference and the code. */
export function accessCodeHash(reference: string, code: string): string {
  return createHash("sha256").update(`${reference}:${code.toUpperCase().replace(/[\s-]+/g, "")}`).digest("hex");
}
