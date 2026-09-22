/**
 * Which academic session a School set-up page shows (Classes and Sections,
 * Subjects), as a row of pills. The chosen
 * session travels in the address (?session=<id>), so a link to a Class's page
 * keeps it and the browser's Back button returns to it. Shown only when the
 * school has more than one session: with one, there is nothing to choose.
 *
 * The shown session is plain text marked aria-current, not a link to the page
 * already open. The school's current session says so in visible words, so the
 * difference never rests on colour alone.
 *
 * No hooks: it renders on the server, inside the page.
 */

import Link from "next/link";

export type SessionPill = { id: string; name: string };

export default function SessionSwitcher({
  sessions,
  shownId,
  currentId,
  basePath,
  label,
  currentMark,
  className = "",
}: {
  sessions: readonly SessionPill[];
  shownId: string;
  currentId: string | null;
  /** The page's own address, without the query: /<school>/admin/subjects. */
  basePath: string;
  /** The nav's name for screen readers: "Session". */
  label: string;
  /** Written after the current session's name: "(current)". */
  currentMark: string;
  className?: string;
}) {
  if (sessions.length < 2) return null;
  const pill =
    "inline-flex items-center min-h-[44px] rounded-full border px-4 text-[15px] transition-colors focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2";
  return (
    <nav aria-label={label} className={className}>
      <ul className="flex flex-wrap gap-2">
        {sessions.map((s) => {
          const words = s.id === currentId ? `${s.name} ${currentMark}` : s.name;
          return (
            <li key={s.id}>
              {s.id === shownId ? (
                <span aria-current="true" className={`${pill} border-text bg-text text-bg font-medium`}>
                  {words}
                </span>
              ) : (
                <Link
                  href={`${basePath}?session=${encodeURIComponent(s.id)}`}
                  className={`${pill} border-muted/75 bg-bg text-text hover:border-muted`}
                >
                  {words}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
