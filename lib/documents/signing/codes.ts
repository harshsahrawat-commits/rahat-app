/**
 * The six-digit code a signer types (the signing tail's S2;
 * docs/documents.md, section 4, "Signing": "a fresh six-digit code Rahat
 * emails them"). Rahat's server makes it, emails it and hands the database only its
 * hash, sha256 of "<code id>:<code>", so a code is tied to its own row and the
 * database never holds the digits (signing_code_make() in
 * 20261111060000_signing_documents.sql, which checks the same way).
 *
 * Server only: the code comes from node:crypto.
 */

import { createHash, randomInt, randomUUID } from "node:crypto";

/** A new code: six digits, each equally likely, and the id its row is kept under. */
export function makeSigningCode(): { id: string; code: string } {
  return { id: randomUUID(), code: String(randomInt(0, 1_000_000)).padStart(6, "0") };
}

/** The code as the database keeps it: sha256 of "<id>:<code>", in hex. */
export function hashSigningCode(id: string, code: string): string {
  return createHash("sha256").update(`${id}:${code}`, "utf8").digest("hex");
}

/** Six digits as people type them, spaces and dashes taken out; null for anything else. */
export function normalizeSigningCode(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const digits = input.replace(/[\s-]/g, "");
  return /^[0-9]{6}$/.test(digits) ? digits : null;
}
