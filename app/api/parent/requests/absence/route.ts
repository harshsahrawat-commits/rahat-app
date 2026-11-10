import { createRateLimiter } from "@/lib/rate-limit";
import { todayInIndia } from "@/lib/attendance/register";
import { isValidISODate } from "@/lib/dates";
import {
  ABSENCE_WORDS,
  ABSENCE_WORDS_MAX,
  absenceBody,
  absenceRecipient,
  absenceTitle,
  alreadyTold,
  canTell,
  firstNameOf,
  isAbsenceAnswer,
  lastChangeableDay,
} from "@/lib/requests/absence";
import { isId, refusalFor, REQUEST_WORDS } from "@/lib/requests/compose";
import { familyQuietLine, parentJson as json, readBody, readFamily } from "@/lib/requests/family";
import { readRequestPeople } from "@/lib/requests/read";
import { resolveApiSession } from "@/lib/supabase/api-session";

export const runtime = "nodejs";

// A tap on an absence item; a family has few absences in a day.
const limiter = createRateLimiter({ windowMs: 60_000, max: 10 });

const words = REQUEST_WORDS.errors;
const refused = ABSENCE_WORDS.refusals;

/**
 * POST /api/parent/requests/absence — a parent tells the school about a day
 * their child was marked absent (capability 3, R7; docs/communication-plan.md,
 * the owner's answer 17 of 9 November 2026). Body: `{ requestKey, childId,
 * day, answer: "unwell" | "family" | "travelling" | "other" | "present",
 * words? }`.
 *
 * A reason (Unwell, Family matter, Travelling, or Other with the parent's
 * words) goes to the child's Class teacher, else the office, and closes at
 * once: it tells, it asks nothing, so the Class teacher finds it under "For
 * your information" (lib/requests/news.ts). "present" asks the Class teacher
 * to check the register, needed by the last day the register can change,
 * and stays open for the answer. Both are requests about one day of the
 * child (`about_on`), which only this route writes (lib/requests/absence.ts).
 *
 * Checked first, in order: the words, the child is one of the parent's, the
 * day (a reason within the last 30 days, a correction while the register can
 * change), the child was marked absent that day (parent_child_attendance()),
 * and the family has not already sent the same note. send_request() then
 * checks the parent and the person again, and the same key sends once.
 */
export async function POST(req: Request) {
  const session = await resolveApiSession(req);
  if (!session) return json({ ok: false, error: words.signIn }, 401);
  const limit = limiter.check(session.user.id);
  if (!limit.ok) {
    const retryAfterSec = Math.max(1, Math.ceil(limit.retryAfterMs / 1000));
    return json({ ok: false, error: "Too many at once. Wait a moment." }, 429, { "Retry-After": String(retryAfterSec) });
  }

  const body = await readBody(req);
  const { requestKey, childId, day, answer } = body;
  const said = typeof body.words === "string" ? body.words : "";
  if (!isId(requestKey) || !isId(childId) || typeof day !== "string" || !isValidISODate(day) || !isAbsenceAnswer(answer)) {
    return json({ ok: false, error: words.tryAgain }, 400);
  }
  if (said.trim().length > ABSENCE_WORDS_MAX) return json({ ok: false, error: refused.tooLong, field: "words" }, 400);
  if (answer === "other" && !said.trim()) return json({ ok: false, error: refused.otherWords, field: "words" }, 400);

  const today = todayInIndia();
  const when = canTell(answer, day, today);
  if (when !== "ok") return json({ ok: false, error: when === "too_late" ? refused.tooLate : refused.tooOld }, 409);

  const family = await readFamily(session.supabase);
  if (!family.ok) return failed(session.user.id, family.error, "family");
  const child = family.children.find((c) => c.id.toLowerCase() === childId.toLowerCase());
  if (!child) return json({ ok: false, error: words.notParent }, 404);

  const [student, register, earlier] = await Promise.all([
    session.supabase.from("students").select("id, full_name").eq("id", child.id).limit(1),
    session.supabase.rpc("parent_child_attendance", { stu: child.id }),
    session.supabase
      .from("requests")
      .select("id, title, asker_kind, about_student_id, about_on, needed_by, state")
      .eq("school_id", child.schoolId)
      .eq("about_student_id", child.id)
      .eq("about_on", day),
  ]);
  const broken = [student, register, earlier].find((r) => r.error);
  if (broken) return failed(session.user.id, broken.error, "read");
  const fullName = student.data?.[0]?.full_name;
  if (!fullName) return json({ ok: false, error: words.notParent }, 404);
  const first = firstNameOf(fullName);

  if (!(register.data ?? []).some((row) => row.day === day && row.status === "absent")) {
    return json({ ok: false, error: refused.notAbsent(first) }, 409);
  }
  const sent = alreadyTold(
    (earlier.data ?? []).map((r) => ({
      askerKind: r.asker_kind,
      aboutOn: r.about_on,
      neededBy: r.needed_by,
      aboutStudentId: r.about_student_id,
      state: r.state,
      id: r.id,
      title: r.title,
    })),
    child.id,
    day,
    answer,
  );
  if (sent) return json({ ok: false, error: refused.already(sent.title), id: sent.id }, 409);

  let to;
  try {
    to = absenceRecipient(await readRequestPeople(session.supabase, child.schoolId, "parent", child.id));
  } catch (e) {
    return failed(session.user.id, e, "people");
  }
  if (!to) return json({ ok: false, error: refused.nobody(first) }, 409);

  const message = absenceBody(answer, fullName, day, said);
  if (!message) return json({ ok: false, error: refused.otherWords, field: "words" }, 400);
  const { data, error } = await session.supabase.rpc("send_request", {
    p_school_id: child.schoolId,
    p_request_key: requestKey,
    p_side: "parent",
    p_to_kind: to.kind,
    p_to_staff_id: to.kind === "staff" ? to.staffId : null,
    p_kind: "question",
    p_title: absenceTitle(answer, fullName, day),
    p_body: message,
    p_about_student_id: child.id,
    p_about_on: day,
    ...(answer === "present" ? { p_needed_by: lastChangeableDay(day) } : {}),
  });
  if (error) {
    const known = refusalFor(error.hint);
    if (known) return json({ ok: false, error: known.error }, error.code === "42501" ? 403 : 409);
    if (error.code === "42501") return json({ ok: false, error: words.notParent }, 403);
    return failed(session.user.id, error, "send");
  }
  const row = data?.[0];
  if (!row) return failed(session.user.id, new Error("send_request answered no row"), "send");

  // A reason tells and asks nothing, so it closes at once. Should closing
  // fail, it was still sent: it waits for an answer like any question.
  if (answer !== "present") {
    const done = await session.supabase.rpc("mark_request_done", { p_request_id: row.request_id });
    if (done.error) console.error("[parent/requests/absence] sent, but couldn't close the reason:", done.error);
  }
  const quiet = await familyQuietLine(session.supabase, child.schoolId, new Date(), row.recipient_name);
  return json({ ok: true, id: row.request_id, recipientName: row.recipient_name, quiet });
}

/** A read or the write failed: never the parent's fault, so the rate slot goes back. */
function failed(userId: string, error: unknown, what: string) {
  limiter.forget(userId);
  console.error(`[parent/requests/absence] ${what} failed:`, error);
  return json({ ok: false, error: words.tryAgain }, 502);
}
