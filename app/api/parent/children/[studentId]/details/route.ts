import { todayInIndia } from "@/lib/attendance/register";
import { DETAIL_REFUSALS, isChildField, isDetailHint, isHealthField, isParentField, toChildDetails } from "@/lib/parent/details";
import { toChecks, toConfirmation } from "@/lib/parent/confirmation";
import { createRateLimiter } from "@/lib/rate-limit";
import { isId } from "@/lib/requests/compose";
import { parentJson as json, readBody } from "@/lib/requests/family";
import { resolveApiSession } from "@/lib/supabase/api-session";

export const runtime = "nodejs";

// Their own limiters, as every section of a child's page has: reading the
// details, and changing one, which a family does a few times a year.
const reads = createRateLimiter({ windowMs: 60_000, max: 60 });
const changes = createRateLimiter({ windowMs: 60_000, max: 20 });

const NOT_YOURS = "That child isn't on your list.";
const FAILED = "Couldn't load right now. Try again in a moment.";
const NOT_NOW = "These details can't be changed any more.";
/** Longer than any detail the database keeps (a health fact is at most 500 letters), so a giant body is refused before it travels. */
const LONGEST = 600;

type Params = { params: Promise<{ studentId: string }> };

/**
 * GET /api/parent/children/[studentId]/details — the details the family
 * holds the pen on for one of their children (lib/parent/details.ts): the
 * child's name, date of birth, gender, category, parents' names, Aadhaar
 * and the family's address (child_record()), each parent's name, phone, PAN and blood group
 * (child_family_contacts()), the emergency contacts, the child's standing
 * health facts (family_child_health(); never the school's dated notes), and
 * every change saved, newest first (child_detail_changes()); and whether
 * the family has confirmed them since they were last due, with the checks
 * the school asked still open (child_details_confirmation(),
 * child_detail_checks(), 20261222185000). Answers
 * `{ ok, today, details, confirmation, checks }`.
 *
 * Only for the caller's OWN child: the id must be one
 * `parent_children_display()` names, as the child's own endpoint checks,
 * because a member of staff reads these functions for children the access
 * rule reaches and must not get a family's page for them. 404, never 403,
 * for any other id.
 */
export async function GET(req: Request, { params }: Params) {
  const session = await resolveApiSession(req);
  if (!session) return json({ ok: false, error: "Sign in again." }, 401);
  const limit = reads.check(session.user.id);
  if (!limit.ok) return tooMany(limit.retryAfterMs);

  const { studentId } = await params;
  if (!isId(studentId)) return json({ ok: false, error: NOT_YOURS }, 404);

  const read = await readDetails(session, studentId);
  if ("error" in read) return failedRead(session.user.id, read.error);
  if (!read.body) return json({ ok: false, error: NOT_YOURS }, 404);
  return json({ ok: true, ...read.body });
}

type Session = NonNullable<Awaited<ReturnType<typeof resolveApiSession>>>;

/** The details as the page shows them; no body when the child is not the caller's own. */
async function readDetails(session: Session, studentId: string) {
  const [own, child, record, contacts, emergency, history, health, confirmed, checks] = await Promise.all([
    session.supabase.rpc("parent_children_display"),
    session.supabase.from("students").select("id, full_name").eq("id", studentId).is("archived_at", null).maybeSingle(),
    session.supabase.rpc("child_record", { p_student: studentId }),
    session.supabase.rpc("child_family_contacts", { p_student: studentId }),
    session.supabase.from("student_emergency_contacts").select("position, full_name, relation, phone").eq("student_id", studentId).order("position"),
    session.supabase.rpc("child_detail_changes", { p_student: studentId }),
    session.supabase.rpc("family_child_health", { p_student: studentId }),
    session.supabase.rpc("child_details_confirmation", { p_student: studentId }),
    session.supabase.rpc("child_detail_checks", { p_student: studentId }),
  ]);
  const error = own.error ?? child.error ?? record.error ?? contacts.error ?? emergency.error ?? history.error ?? health.error ?? confirmed.error ?? checks.error;
  if (error) return { error };
  const mine = (own.data ?? []).find((row) => row.student_id === studentId);
  if (!child.data || !mine) return { body: null };

  // The signed-in parent's own record at the child's school, so the page knows
  // which parent holding a sign-in is the one using it now.
  const me = await session.supabase.from("guardians").select("id").eq("user_id", session.user.id).eq("school_id", mine.school_id).maybeSingle();
  if (me.error) return { error: me.error };

  return {
    body: {
    today: todayInIndia(),
    // Who is signed in, so the page keeps "Who is this?" for this sign-in only.
    signedIn: session.user.id,
    details: toChildDetails(child.data.full_name, record.data?.[0] ?? null, contacts.data ?? [], emergency.data ?? [], history.data ?? [], me.data?.id ?? null, health.data?.[0] ?? null),
    confirmation: toConfirmation(confirmed.data?.[0] ?? null),
    checks: toChecks(checks.data ?? []),
    },
  };
}

/**
 * POST /api/parent/children/[studentId]/details — the family changes one
 * detail. It applies at once, nobody approves it, and the record keeps the
 * old value, who changed it and when (audit F-004, F-010). Body, one of:
 *
 *   `{ kind: "detail", field, value, who, parent? }` — `field` is the child's
 *   full_name, date_of_birth, gender, social_category, father_name,
 *   mother_name, aadhaar or the family's address, or a parent's parent_name, parent_phone, parent_pan or
 *   parent_blood_group, which names the parent in `parent`; a blank value
 *   takes away a detail that may be left empty.
 *
 *   `{ kind: "emergency", position, name, relation, phone, who }` — emergency
 *   contact 1 or 2; a blank name takes it away.
 *
 *   `{ kind: "confirm", who, seen }` — the family confirms the child's details as
 *   they stand, this session or for the school's ask (family_confirm_details(),
 *   20261222185000); it answers what the
 *   school had asked up to `seen`, the latest ask or check on the page (asksSeen()).
 *
 *   `{ kind: "health", field, value, who }` — the child's blood_group,
 *   conditions, allergies or medicines (family_change_health(),
 *   20261222130000); a blank value takes it away.
 *
 * A saved change answers `{ ok: true, now }`, `now` being what GET answers,
 * when it could be read.
 *
 * `who` is the parent making the change, from the page's "Who is this?". The
 * database checks everything (family_change_detail(),
 * family_set_emergency_contact(), family_change_health()): that the child is the caller's and still
 * at the school, that `who` and `parent` may be named from this sign-in, and
 * every value. Its refusals come back in words, with the detail they concern.
 */
export async function POST(req: Request, { params }: Params) {
  const session = await resolveApiSession(req);
  if (!session) return json({ ok: false, error: "Sign in again." }, 401);
  const limit = changes.check(session.user.id);
  if (!limit.ok) return tooMany(limit.retryAfterMs);

  const { studentId } = await params;
  if (!isId(studentId)) return json({ ok: false, error: NOT_YOURS }, 404);
  const body = await readBody(req);
  if (!isId(body.who)) return refused("who");
  if (body.kind === "confirm") return confirm(session, studentId, body.who, body.seen);

  const text = (value: unknown): string | null | false =>
    value === null || value === undefined ? null : typeof value === "string" && value.length <= LONGEST ? value : false;

  let call;
  if (body.kind === "detail") {
    const value = text(body.value);
    if (value === false) return refused(isChildField(body.field) || isParentField(body.field) ? body.field : "field");
    if (isChildField(body.field)) {
      call = session.supabase.rpc("family_change_detail", { p_student: studentId, p_field: body.field, p_value: value, p_who: body.who });
    } else if (isParentField(body.field)) {
      if (!isId(body.parent)) return refused("guardian");
      call = session.supabase.rpc("family_change_detail", { p_student: studentId, p_field: body.field, p_value: value, p_who: body.who, p_guardian: body.parent });
    } else {
      return refused("field");
    }
  } else if (body.kind === "health") {
    if (!isHealthField(body.field)) return refused("field");
    const value = text(body.value);
    if (value === false) return refused(body.field);
    call = session.supabase.rpc("family_change_health", { p_student: studentId, p_field: body.field, p_value: value, p_who: body.who });
  } else if (body.kind === "emergency") {
    if (body.position !== 1 && body.position !== 2) return refused("position");
    const name = text(body.name);
    const relation = text(body.relation);
    const phone = text(body.phone);
    if (name === false) return refused("emergency_name");
    if (relation === false) return refused("emergency_relation");
    if (phone === false) return refused("emergency_phone");
    call = session.supabase.rpc("family_set_emergency_contact", {
      p_student: studentId,
      p_position: body.position,
      p_full_name: name,
      p_relation: relation,
      p_phone: phone,
      p_who: body.who,
    });
  } else {
    return refused("field");
  }

  const { error } = await call;
  if (error) {
    // 42501: not the caller's child, or no longer at the school. A stranger's
    // child and a made-up id stay one 404; the family's own child after the
    // last day is told the details are closed.
    if (error.code === "42501") {
      const own = await session.supabase.rpc("parent_children_display");
      if (own.error) return failedChange(session.user.id, own.error);
      return (own.data ?? []).some((row) => row.student_id === studentId)
        ? json({ ok: false, error: NOT_NOW }, 409)
        : json({ ok: false, error: NOT_YOURS }, 404);
    }
    if (isDetailHint(error.hint)) return refused(error.hint);
    return failedChange(session.user.id, error);
  }
  return savedAnswer(session, studentId);
}

/**
 * The answer to a saved change carries the details as they now stand, so the
 * page never offers the old value again (#1767). The change is saved whether
 * or not that read works: without it, the page reads again itself.
 */
async function savedAnswer(session: Session, studentId: string) {
  const read = await readDetails(session, studentId);
  if ("error" in read) console.error("[parent/children/:id/details] read after a save failed:", read.error);
  return json(read && "body" in read && read.body ? { ok: true, now: read.body } : { ok: true });
}

/** The family confirms: the database checks the child is theirs and still at the school, and who. */
async function confirm(session: NonNullable<Awaited<ReturnType<typeof resolveApiSession>>>, studentId: string, who: string, seen: unknown) {
  if (seen !== null && seen !== undefined && (typeof seen !== "string" || seen.length > 40 || Number.isNaN(Date.parse(seen)))) return refused("field");
  const { error } = await session.supabase.rpc("family_confirm_details", { p_student: studentId, p_who: who, p_asks_seen: seen ?? undefined });
  if (!error) return savedAnswer(session, studentId);
  if (error.code === "42501") {
    const own = await session.supabase.rpc("parent_children_display");
    if (own.error) return failedChange(session.user.id, own.error);
    return (own.data ?? []).some((row) => row.student_id === studentId)
      ? json({ ok: false, error: NOT_NOW }, 409)
      : json({ ok: false, error: NOT_YOURS }, 404);
  }
  if (isDetailHint(error.hint)) return refused(error.hint);
  return failedChange(session.user.id, error);
}

/** A change the database or this endpoint refused, in words, naming the detail it concerns. */
function refused(hint: string) {
  return json({ ok: false, error: DETAIL_REFUSALS[hint] ?? DETAIL_REFUSALS.field, field: hint }, 400);
}

function tooMany(retryAfterMs: number) {
  const retryAfterSec = Math.max(1, Math.ceil(retryAfterMs / 1000));
  return json({ ok: false, error: "Too many at once. Wait a moment." }, 429, { "Retry-After": String(retryAfterSec) });
}

/** A read failed: never the family's fault, so the rate slot goes back, and never an empty page. */
function failedRead(userId: string, error: unknown) {
  reads.forget(userId);
  console.error("[parent/children/:id/details] read failed:", error);
  return json({ ok: false, error: FAILED }, 502);
}

function failedChange(userId: string, error: unknown) {
  changes.forget(userId);
  console.error("[parent/children/:id/details] change failed:", error);
  return json({ ok: false, error: "Couldn't save right now. Try again in a moment." }, 502);
}
