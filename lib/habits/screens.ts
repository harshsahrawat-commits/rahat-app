/**
 * Habits' words for a screen (capability 4, docs/habits-plan.md): the
 * address pattern a visit is kept under, what the screen was about, and the
 * checks the database makes on both (migration 20261101090000_habits.sql).
 *
 * A visit never keeps the address itself. "/sunrise/students/1f0c…" is kept
 * as the screen "/students/[studentId]" about the child 1f0c…: the school is
 * the row's own column, the id is the subject, and the pattern is the route's
 * own file path under app/[school]/. So the record holds which door, when and
 * about what, and nothing that was on the page.
 *
 * Pure on purpose: the recorder (components/app/VisitRecorder.tsx) runs this
 * in the browser, the route (app/api/habits/visit) checks with it again, and
 * both are tested here without a database.
 */

/** What a screen can be about, as habit_visits.subject_kind holds it. */
export const SUBJECT_KINDS = [
  "section",
  "child",
  "application",
  "staff",
  "class",
  "group",
  "test",
  "notice",
] as const;
export type SubjectKind = (typeof SUBJECT_KINDS)[number];

/**
 * The route's own name for each id, and the kind of record it is. A dynamic
 * segment not named here is still kept as its pattern ("[area]"), about
 * nothing.
 */
const PARAM_KINDS: Record<string, SubjectKind> = {
  studentId: "child",
  sectionId: "section",
  applicationId: "application",
  staffId: "staff",
  classId: "class",
  groupId: "group",
  testId: "test",
  noticeId: "notice",
};

/** One visit, as record_visit() takes it. */
export type ScreenVisit = {
  screen: string;
  subjectKind: SubjectKind | null;
  subjectId: string | null;
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// The same three rules as habit_visits_screen_check: at most 160 characters,
// "/" or slash-separated lower-case words and [names], and nothing that looks
// like an id.
const SCREEN_RE = /^(\/|(\/([a-z][a-z0-9-]*|\[[a-zA-Z]+\]))+)$/;
const ID_LIKE_RE = /[0-9a-f]{8}-[0-9a-f]{4}-/;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}

/** Whether a screen is one the database will keep (habits_screen_check). */
export function isScreen(value: unknown): value is string {
  return typeof value === "string" && value.length <= 160 && SCREEN_RE.test(value) && !ID_LIKE_RE.test(value);
}

export function isSubjectKind(value: unknown): value is SubjectKind {
  return typeof value === "string" && (SUBJECT_KINDS as readonly string[]).includes(value);
}

/**
 * The visit a staff page stands for, from its address and the route's params
 * (Next.js's useParams()), or null when nothing should be recorded.
 *
 * - The address must sit under the school in the params: "/<school>/…".
 * - Each segment the route filled from a param becomes "[name]"; the rest
 *   stay as they are, so the pattern is the route's own path.
 * - A catch-all param (an array) is the "page not found" route under a school
 *   (app/[school]/[...rest]), never a screen: nothing is recorded.
 * - The subject is the id of the deepest param named in PARAM_KINDS. A screen
 *   with no such param is about nothing.
 */
export function visitFor(pathname: string, params: Record<string, string | string[] | undefined>): ScreenVisit | null {
  const school = params.school;
  if (typeof school !== "string" || !school) return null;

  const segments = pathname.split("/").filter(Boolean).map(decodeSegment);
  if (segments.length === 0 || segments[0] !== school) return null;

  const named = new Map<string, string>();
  for (const [name, value] of Object.entries(params)) {
    if (name === "school" || value === undefined) continue;
    if (Array.isArray(value)) return null;
    named.set(value, name);
  }

  let subject: { kind: SubjectKind; id: string } | null = null;
  const parts: string[] = [];
  for (const segment of segments.slice(1)) {
    const name = named.get(segment);
    if (name === undefined) {
      parts.push(segment);
      continue;
    }
    parts.push(`[${name}]`);
    const kind = PARAM_KINDS[name];
    if (kind && isUuid(segment)) subject = { kind, id: segment.toLowerCase() };
  }

  const screen = "/" + parts.join("/");
  if (!isScreen(screen)) return null;
  return { screen, subjectKind: subject?.kind ?? null, subjectId: subject?.id ?? null };
}

/** A segment as the route sees it; an address that is not valid encoding stays as typed. */
function decodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

/**
 * The pages everyone lands on after signing in, which are never habits
 * themselves (docs/habits-plan.md, section 2): the home page, and the admin's
 * School set-up. They are still recorded, as the screen a person came from.
 */
export const LANDING_SCREENS: readonly string[] = ["/", "/admin"];

/** The address of a screen at a school, for a link: "/<school>/students/<id>". */
export function hrefFor(school: string, screen: string, subjectId: string | null): string | null {
  if (!isScreen(screen)) return null;
  const params = screen.match(/\[[a-zA-Z]+\]/g) ?? [];
  // Only a screen about one record, with one [param], can be filled in.
  if (params.length > 1 || (params.length === 1) !== Boolean(subjectId)) return null;
  const path = params.length === 1 ? screen.replace(params[0]!, encodeURIComponent(subjectId!)) : screen;
  return `/${encodeURIComponent(school)}${path === "/" ? "" : path}`;
}
