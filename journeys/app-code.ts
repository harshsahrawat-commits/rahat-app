// The code an authenticator app shows, worked out the same way, so the user
// journeys can sign the Rahat team in through its second step (#1003) with the
// made-up key of the test stack (supabase/seed.sql).
import { createHmac } from "node:crypto";

/**
 * The six-digit code an authenticator app shows for a key at a moment (RFC
 * 6238: 30-second steps, SHA-1, as Google Authenticator and Supabase use).
 */
export function appCode(base32Key: string, at = Date.now()): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const c of base32Key.replace(/=+$/, "").toUpperCase()) bits += alphabet.indexOf(c).toString(2).padStart(5, "0");
  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  const step = Buffer.alloc(8);
  step.writeBigUInt64BE(BigInt(Math.floor(at / 30_000)));
  const mac = createHmac("sha1", Buffer.from(bytes)).update(step).digest();
  const at4 = mac[mac.length - 1] & 15;
  return String((mac.readUInt32BE(at4) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}
