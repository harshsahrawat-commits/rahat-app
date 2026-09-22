/**
 * Which academic session a School set-up page shows, and a check on ids that
 * arrive in an address or a form. Shared by the Classes and Sections pages and
 * the Subjects pages, which both show one session at a time.
 */

/**
 * The session a page shows: the one in the address (?session=, first value if
 * repeated) when it is one of the school's; else the school's current session;
 * else the one that starts latest. Null only when the school has no session.
 */
export function shownSession<T extends { id: string; startsOn: string }>(
  sessions: readonly T[],
  currentId: string | null,
  requested: unknown,
): T | null {
  const asked = Array.isArray(requested) ? requested[0] : requested;
  const byId = (id: unknown) => (typeof id === "string" ? (sessions.find((s) => s.id === id) ?? null) : null);
  const found = byId(asked) ?? byId(currentId);
  if (found) return found;
  let latest: T | null = null;
  for (const s of sessions) if (!latest || s.startsOn > latest.startsOn) latest = s;
  return latest;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Whether a value is a database id. An id from the address or a form is
 * checked before it reaches a query: a typo gives "not found", not an error.
 */
export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}
