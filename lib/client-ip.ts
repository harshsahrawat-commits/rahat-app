/**
 * Best-effort client IP, for the soft limits on Rahat's public forms (the
 * waitlist, a school's admission form). Prefer x-real-ip, which Vercel's proxy
 * sets to the true client address and a client cannot overwrite. Fall back to
 * the LAST entry of x-forwarded-for (the hop nearest our proxy) rather than the
 * first, which is fully client-controlled and was trivially spoofable for
 * bypassing the limit. IP rate limiting on a public form is best-effort by
 * nature. A signature's record keeps the same address (the signing tail's
 * S2), read from a server action's headers.
 */
export function getClientIp(req: { headers: { get(name: string): string | null } }): string {
  const real = req.headers.get("x-real-ip");
  if (real) return real.trim();
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) {
    const parts = fwd
      .split(",")
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.length) return parts[parts.length - 1]!;
  }
  return "unknown";
}
