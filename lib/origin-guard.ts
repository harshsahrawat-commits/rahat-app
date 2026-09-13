/**
 * Cross-site origin detection for the API routes — defense in depth, not a
 * patch for an open hole.
 *
 * The wall that actually blocks a cross-site cookie-bearing POST today is
 * `SameSite=Lax` on the Supabase session cookies. That is `@supabase/ssr`'s
 * DEFAULT, though — a library default this repo does not pin, so nothing here
 * would notice if it changed. This check is the second, explicit layer, applied
 * in `middleware.ts` before the session refresh.
 *
 * The rules, and why each one is that way:
 *   - Origin ABSENT → not cross-site. Browsers send `Origin` on every
 *     cross-origin request and on every unsafe-method same-origin one;
 *     non-browser clients (curl, a server-to-server call) legitimately omit it,
 *     and authentication still gates them. Refusing on absence would break them
 *     for no security gain.
 *   - Origin PRESENT and its host differs from the request's `Host` → cross
 *     site. Ports are part of the comparison (`URL.host`, not `hostname`): a
 *     different port is a different origin, whatever the browser's cookie rules
 *     say about it.
 *   - Origin PRESENT but unparseable → cross site. Fail CLOSED: a header we
 *     cannot read is not a header we may wave through. This also covers the
 *     literal `Origin: null` an opaque origin (a sandboxed iframe, some
 *     redirect chains) sends.
 *
 * Pure and header-shaped on purpose — no NextRequest, no cookies, no session.
 * The logic is entirely testable here, so the middleware stays a two-line wire.
 */
export function crossSiteOrigin(
  originHeader: string | null,
  host: string | null,
): boolean {
  if (!originHeader) return false;
  let originHost: string;
  try {
    originHost = new URL(originHeader).host;
  } catch {
    return true;
  }
  if (!originHost) return true;
  return originHost !== host;
}
