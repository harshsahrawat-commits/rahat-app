/**
 * Sanitize a `next` redirect target so we never honor an off-origin or
 * protocol-relative URL after auth — that's the open-redirect class of bug.
 *
 * Returns a safe path (always starting with a single "/"), or the fallback.
 *
 * Defense layers, in order:
 *   1. Must start with "/"  (rejects absolute URLs like https://evil.com,
 *      bare hostnames, and inputs prefixed by whitespace since those don't
 *      start with "/")
 *   2. Must not start with "//"  (protocol-relative → off-origin)
 *   3. Must not start with "/\"  (some browsers normalize this to "//")
 *   4. Must not contain whitespace anywhere. The actual attack vector here
 *      is CR/LF in the path: a downstream caller that naively concatenates
 *      this into a Location header would enable response-splitting. \s
 *      catches CR/LF/tab/space/FF/VT plus a few Unicode space marks —
 *      sufficient for the threat model. None of those characters appear
 *      in legitimate redirect targets anyway.
 */
export function safeNext(raw: string | null | undefined, fallback = "/app"): string {
  if (!raw) return fallback;
  if (!raw.startsWith("/") || raw.startsWith("//")) return fallback;
  if (raw.startsWith("/\\")) return fallback;
  if (/\s/.test(raw)) return fallback;
  return raw;
}

/** A host that can never be ours: a `next` that resolves off it is not in-app. */
const PARSE_BASE = "http://rahat.invalid";

function parseInApp(next: string): URL | null {
  try {
    const url = new URL(next, PARSE_BASE);
    return url.origin === PARSE_BASE ? url : null;
  } catch {
    return null;
  }
}

/**
 * A remembered address as the in-app URL a browser would go to, or null when
 * it is never honoured: off our origin, or carrying a backslash or an encoded
 * slash or backslash in the PATH, which is a segment boundary in disguise. The
 * query is left alone: `?day=2026%2F09` is nobody's business.
 */
function rememberedUrl(raw: string | null | undefined): URL | null {
  const next = safeNext(raw, "");
  if (!next || next.includes("\\")) return null;
  const url = parseInApp(next);
  if (!url) return null;
  if (url.pathname.includes("//") || /%2f|%5c/i.test(url.pathname)) return null;
  return url;
}

/**
 * Where a signed-in person lands, given the address that was remembered for
 * them (`next`) and their own school's slug (null for a parent).
 *
 * safeNext() only proves `next` is on our origin. It says nothing about whether
 * the address EXISTS or is THEIRS, and every top-level path is read as a school
 * (`/login` is "the school called login"), so an honoured junk `next` turned a
 * successful sign-in into "Page not found". The rule: go there only if it is
 * beneath the person's own school or the parent surface; otherwise go home.
 * A typo and another school's address are treated alike on purpose, so the
 * answer never reveals whether some other school exists.
 *
 * The address is normalised the way a browser will normalise it BEFORE it is
 * checked: `/my-school/%2e%2e/other-school` resolves to `/other-school`, which a
 * check on the raw string would wave through. The normalised form is what is
 * returned, which also keeps a non-ASCII `next` from reaching a Location header
 * unencoded. The slug is matched case-insensitively and rebuilt with its real
 * spelling; only the person's own slug is ever substituted.
 *
 * Home is derived here, never passed in, and is never /app or /sign-in, so no
 * caller can build a redirect loop out of this. An admin's home is the school's
 * set-up area (docs/school-architecture.md, part 10); everything else about a
 * remembered address is the same for them.
 */
export function destinationFor(
  raw: string | null | undefined,
  schoolSlug: string | null,
  isAdmin = false,
): string {
  const home = schoolSlug ? (isAdmin ? `/${schoolSlug}/admin` : `/${schoolSlug}`) : "/parent";

  const url = rememberedUrl(raw);
  if (!url) return home;

  const path = url.pathname;
  if (path === "/parent" || path.startsWith("/parent/")) return path + url.search;

  if (schoolSlug) {
    const segments = path.split("/");
    if ((segments[1] ?? "").toLowerCase() === schoolSlug.toLowerCase()) {
      segments[1] = schoolSlug;
      return segments.join("/") + url.search;
    }
  }
  return home;
}

/**
 * Route a remembered address through /app, the one place that knows the
 * person's school and applies destinationFor(). Used wherever someone BECOMES
 * or IS signed in with a `next` in hand (the auth callback, and middleware
 * moving a signed-in user off /sign-in), so neither needs a database lookup and
 * the rule lives in one function. The encoding matches AuthForm's.
 */
export function viaEntry(raw: string | null | undefined): string {
  const url = parseInApp(safeNext(raw));
  if (!url) return "/app";
  // Already the entry point (possibly carrying its own ?next): leave it be.
  if (url.pathname === "/app") return url.pathname + url.search;
  return `/app?next=${encodeURIComponent(url.pathname + url.search)}`;
}

/**
 * Which of a person's schools a remembered address lies beneath, for someone
 * on the staff of more than one (#312): /app then goes there instead of asking
 * them to choose. Null when it names none of them. Read the way
 * destinationFor() reads it, so the two never disagree about an address.
 */
export function schoolOfNext(raw: string | null | undefined, slugs: readonly string[]): string | null {
  const url = rememberedUrl(raw);
  if (!url) return null;
  const first = (url.pathname.split("/")[1] ?? "").toLowerCase();
  return slugs.find((slug) => slug.toLowerCase() === first) ?? null;
}

/** The Rahat team's own area (app/team): where a team member lands. */
export const TEAM_HOME = "/team";

/**
 * Where a member of the Rahat team lands, given the address remembered for
 * them: there only when it is the team's area or beneath it, and otherwise
 * the team's home. Read the way destinationFor() reads a remembered address,
 * so an off-origin or disguised one is never honoured. A team member is on no
 * school's staff and is nobody's parent, so no school's address and no
 * /parent address is theirs to be sent to.
 */
export function teamDestination(raw: string | null | undefined): string {
  const url = rememberedUrl(raw);
  if (!url) return TEAM_HOME;
  const path = url.pathname;
  return path === TEAM_HOME || path.startsWith(`${TEAM_HOME}/`) ? path + url.search : TEAM_HOME;
}

/** Your bus, the one page a driver and a marshal have in a school (app/[school]/your-bus). */
export function yourBusPath(schoolSlug: string): string {
  return `/${schoolSlug}/your-bus`;
}

/**
 * Where a driver or a marshal lands: their own bus, whatever address of the
 * school was remembered, because no other opens for them. The parent side
 * only when the address names it: a driver whose own child is at a school in
 * Rahat has one sign-in for both.
 */
export function busDestination(raw: string | null | undefined, schoolSlug: string): string {
  const path = rememberedUrl(raw)?.pathname ?? "";
  return path === "/parent" || path.startsWith("/parent/") ? destinationFor(raw, schoolSlug) : yourBusPath(schoolSlug);
}
