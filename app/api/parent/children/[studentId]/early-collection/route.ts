import { todayInIndia } from "@/lib/attendance/register";
import { changedSince, COLLECT_WORDS, collectRefusal, isCollectHint } from "@/lib/early-collection/collect";
import { readChildCollect, type ChildCollect } from "@/lib/early-collection/read";
import { speaksFor } from "@/lib/parent/details";
import { createRateLimiter } from "@/lib/rate-limit";
import { firstNameOf } from "@/lib/requests/absence";
import { isId } from "@/lib/requests/compose";
import { parentJson as json, readBody } from "@/lib/requests/family";
import { resolveApiSession } from "@/lib/supabase/api-session";

export const runtime = "nodejs";

// Their own limiters, as every section of a child's page has: reading, and
// changing the list, which a family does a few times a year.
const reads = createRateLimiter({ windowMs: 60_000, max: 60 });
const changes = createRateLimiter({ windowMs: 60_000, max: 20 });

const NOT_YOURS = "That child isn't on your list.";
const FAILED = "Couldn't load right now. Try again in a moment.";
/** Longer than anything the list keeps (a name is at most 80 letters), so a giant body is refused before it travels. */
const LONGEST = 200;

type Params = { params: Promise<{ studentId: string }> };
type Session = NonNullable<Awaited<ReturnType<typeof resolveApiSession>>>;

/**
 * GET /api/parent/children/[studentId]/early-collection — early collection
 * on the family's page for one of their children (docs/early-collection.md):
 * the school's rule, the list of people other than the parents who may
 * collect the child and whether this family keeps it now, the child's recent
 * collections (who collected, which ID the office checked, who recorded it),
 * and the parents this sign-in may name as the one making a change.
 * Answers `{ ok, today, signedIn, schoolId, collect, speakers }`, with
 * `collect` null while the school's rule gives the family nothing to read.
 *
 * Only for the caller's OWN child: the id must be one
 * `parent_children_display()` names, because a member of staff reads these
 * rows for children their reach gives them and must not get a family's page
 * for them. 404, never 403, for any other id.
 */
export async function GET(req: Request, { params }: Params) {
  const session = await resolveApiSession(req);
  if (!session) return json({ ok: false, error: "Sign in again." }, 401);
  const limit = reads.check(session.user.id);
  if (!limit.ok) return tooMany(limit.retryAfterMs);

  const { studentId } = await params;
  if (!isId(studentId)) return json({ ok: false, error: NOT_YOURS }, 404);

  const own = await session.supabase.rpc("parent_children_display");
  if (own.error) return failedRead(session.user.id, own.error);
  const mine = (own.data ?? []).find((row) => row.student_id === studentId);
  if (!mine) return json({ ok: false, error: NOT_YOURS }, 404);

  const [collect, contacts, me] = await Promise.all([
    readChildCollect(session.supabase, { schoolId: mine.school_id, studentId }),
    session.supabase.rpc("child_family_contacts", { p_student: studentId }),
    // The signed-in parent's own record at the child's school, so the page knows which parent holding a sign-in is using it now.
    session.supabase.from("guardians").select("id").eq("user_id", session.user.id).eq("school_id", mine.school_id).maybeSingle(),
  ]);
  const error = collect.error ?? contacts.error ?? me.error;
  if (error) return failedRead(session.user.id, error);

  const myGuardianId = me.data?.id ?? null;
  return json({
    ok: true,
    today: todayInIndia(),
    // Who is signed in, so the page keeps "Who is this?" for this sign-in only, as the details do.
    signedIn: session.user.id,
    schoolId: mine.school_id,
    collect: collect.data,
    speakers: (contacts.data ?? [])
      .filter((c) => speaksFor({ id: c.guardian_id, holdsSignIn: c.holds_sign_in }, myGuardianId))
      .map((c) => ({ id: c.guardian_id, name: c.full_name, relation: c.relation })),
  });
}

/**
 * POST /api/parent/children/[studentId]/early-collection — at a school where
 * the family keeps the list, a parent adds a person who may collect the
 * child, or takes one off. Body, one of:
 *
 *   `{ kind: "add", who, name, relation, phone }`
 *   `{ kind: "remove", who, personId }`
 *
 * `who` is the parent making the change, from the page's "Who is this?". The
 * database checks everything (add_collect_person(), remove_collect_person()):
 * that the school's rule lets the family keep the list, that the child is the
 * caller's and still at the school, that `who` may be named from this
 * sign-in, the name, relation and mobile, and the ten-person limit. Answers
 * `{ ok, collect }`, the child's early collection as it now stands (null
 * when it was saved but could not be read again), or the refusal in words. A
 * refusal that means the list changed since the page read it (a person
 * already off it, a full list, a list the school has handed to the office)
 * carries the list as it now stands too, as `present` (#1631).
 */
export async function POST(req: Request, { params }: Params) {
  const session = await resolveApiSession(req);
  if (!session) return json({ ok: false, error: "Sign in again." }, 401);
  const limit = changes.check(session.user.id);
  if (!limit.ok) return tooMany(limit.retryAfterMs);

  const { studentId } = await params;
  if (!isId(studentId)) return json({ ok: false, error: NOT_YOURS }, 404);
  const body = await readBody(req);
  if (!isId(body.who)) return json({ ok: false, error: COLLECT_WORDS.pickWho, field: "who" }, 400);

  // The child, read as the parent may read them: a stranger's child and a made-up id are the same 404.
  const own = await session.supabase.rpc("parent_children_display");
  if (own.error) return failedChange(session.user.id, own.error);
  const mine = (own.data ?? []).find((row) => row.student_id === studentId);
  if (!mine) return json({ ok: false, error: NOT_YOURS }, 404);
  const child = await session.supabase.from("students").select("full_name").eq("id", studentId).maybeSingle();
  if (child.error) return failedChange(session.user.id, child.error);
  const first = firstNameOf(child.data?.full_name ?? "");

  const text = (value: unknown): string | false => (typeof value === "string" && value.length <= LONGEST ? value : false);

  let call;
  if (body.kind === "add") {
    const name = text(body.name);
    const relation = text(body.relation);
    const phone = text(body.phone);
    if (name === false) return refused("name", first);
    if (relation === false) return refused("relation", first);
    if (phone === false) return refused("phone", first);
    call = session.supabase.rpc("add_collect_person", { p_student: studentId, p_name: name, p_relation: relation, p_phone: phone, p_who: body.who });
  } else if (body.kind === "remove") {
    if (!isId(body.personId)) return json({ ok: false, error: COLLECT_WORDS.notYourList }, 404);
    // The person must be on this child's list: the function finds them by their id alone.
    const person = await session.supabase
      .from("early_collection_people")
      .select("id, full_name, removed_at")
      .eq("id", body.personId)
      .eq("student_id", studentId)
      .maybeSingle();
    if (person.error) return failedChange(session.user.id, person.error);
    if (!person.data) return json({ ok: false, error: COLLECT_WORDS.notYourList }, 404);
    // Taken off by someone else in the family since the page was read: remove_collect_person() would refuse with "not allowed" alone.
    if (person.data.removed_at) return json({ ok: false, error: COLLECT_WORDS.alreadyOff(person.data.full_name), ...(await presentNow(session, mine.school_id, studentId)) }, 409);
    call = session.supabase.rpc("remove_collect_person", { p_person: body.personId, p_who: body.who });
  } else {
    return json({ ok: false, error: "Something went wrong. Reload the page and try again." }, 400);
  }

  const { error } = await call;
  if (error) {
    // 42501 with no hint: the school's rule does not let the family keep this list (or no longer does), or the child has left.
    if (error.code === "42501" && !isCollectHint(error.hint)) {
      return json({ ok: false, error: COLLECT_WORDS.notYourList, ...(await presentNow(session, mine.school_id, studentId)) }, 409);
    }
    if (isCollectHint(error.hint)) return refused(error.hint, first, changedSince(error.hint) ? await presentNow(session, mine.school_id, studentId) : {});
    return failedChange(session.user.id, error);
  }
  return json({ ok: true, collect: await collectNow(session, mine.school_id, studentId) });
}

/** The child's early collection after a change, which is saved either way: null when it cannot be read again. */
async function collectNow(session: Session, schoolId: string, studentId: string) {
  const read = await readChildCollect(session.supabase, { schoolId, studentId });
  if (read.error) console.error("[parent/children/:id/early-collection] saved, but couldn't read it again:", read.error);
  return read.data;
}

/**
 * After a refusal that means the list changed since the page read it, the child's early collection as it now stands,
 * to send beside the words (#1631); nothing when it cannot be read, and the words stand alone.
 */
async function presentNow(session: Session, schoolId: string, studentId: string): Promise<{ present?: ChildCollect }> {
  const read = await readChildCollect(session.supabase, { schoolId, studentId });
  if (read.error) console.error("[parent/children/:id/early-collection] refused, and couldn't read the list again:", read.error);
  return read.data ? { present: read.data } : {};
}

/** A change the database or this endpoint refused, in words, naming what it concerns. */
function refused(hint: Parameters<typeof collectRefusal>[0], child: string, present: { present?: ChildCollect } = {}) {
  return json({ ok: false, error: hint === "who" ? COLLECT_WORDS.pickWho : collectRefusal(hint, child), field: hint, ...present }, 400);
}

function tooMany(retryAfterMs: number) {
  const retryAfterSec = Math.max(1, Math.ceil(retryAfterMs / 1000));
  return json({ ok: false, error: "Too many at once. Wait a moment." }, 429, { "Retry-After": String(retryAfterSec) });
}

/** A read failed: never the family's fault, so the rate slot goes back, and never an empty section. */
function failedRead(userId: string, error: unknown) {
  reads.forget(userId);
  console.error("[parent/children/:id/early-collection] read failed:", error);
  return json({ ok: false, error: FAILED }, 502);
}

function failedChange(userId: string, error: unknown) {
  changes.forget(userId);
  console.error("[parent/children/:id/early-collection] change failed:", error);
  return json({ ok: false, error: "Couldn't save right now. Try again in a moment." }, 502);
}
