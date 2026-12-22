import { askContactEmailCode, checkContactEmailCode, CONTACT_EMAIL_REFUSALS as R, tellContactEmailChanged, type ContactEmailOutcome } from "@/lib/parent/contact-email";
import { createRateLimiter } from "@/lib/rate-limit";
import { isId } from "@/lib/requests/compose";
import { parentJson as json, readBody } from "@/lib/requests/family";
import { resolveApiSession, type ApiSession } from "@/lib/supabase/api-session";

export const runtime = "nodejs";

// The database allows one code a minute and five an hour for a person; this
// only keeps a stuck button from knocking on it.
const limiter = createRateLimiter({ windowMs: 60_000, max: 10 });

const NOT_YOURS = "That child isn't on your list.";
/** Longer than any address the database keeps (254 letters), so a giant body is refused before it travels. */
const LONGEST = 300;

const NO_WHO = { ok: false, error: R.who, status: 400, field: "who" } as const;

type Params = { params: Promise<{ studentId: string }> };

/**
 * POST /api/parent/children/[studentId]/details/email — the signed-in parent's
 * own contact email, set from their child's page (the families plan, reading
 * 5; audit F-011 b; migration 20261222175000). The office keeps the email
 * they sign in with; this is where everything else Rahat emails the family
 * goes. Every step names `who`, the parent picked under "Who is this?", as a
 * change of any other detail does: most families share one sign-in, and the
 * child's history keeps who made the change. Body, one of:
 *
 *   `{ step: "send", email, who }` — Rahat emails a six-digit code to the new
 *   address (lib/parent/contact-email.ts). Answers `{ ok, email }`, the
 *   address as kept; nothing changes yet.
 *
 *   `{ step: "check", code, who }` — the code typed back. Right, and the address is
 *   the contact email from now on, recorded on every child linked to that
 *   parent. Answers `{ ok, email }`.
 *
 *   `{ step: "remove", who }` — no contact email any more; the family's emails go
 *   to the sign-in email again. Needs no code.
 *
 * Every change is told to the address the parent signs in with, and to the
 * earlier contact email, before this answers. When the sign-in address can't
 * be told, a new contact email is taken away again: the codes to sign a form
 * would go there, and she would not hear of it.
 *
 * Only for the caller's OWN child, as the details endpoint: 404 for any other
 * id. The database decides the rest: that this sign-in's own parent is
 * linked to the child and has confirmed him, that he is still at the school,
 * the address, the pace and the code.
 */
export async function POST(req: Request, { params }: Params) {
  const session = await resolveApiSession(req);
  if (!session) return json({ ok: false, error: "Sign in again." }, 401);
  const limit = limiter.check(session.user.id);
  if (!limit.ok) {
    const retryAfterSec = Math.max(1, Math.ceil(limit.retryAfterMs / 1000));
    return json({ ok: false, error: "Too many at once. Wait a moment." }, 429, { "Retry-After": String(retryAfterSec) });
  }

  const { studentId } = await params;
  if (!isId(studentId)) return json({ ok: false, error: NOT_YOURS }, 404);
  const own = await session.supabase.rpc("parent_children_display");
  if (own.error) return failed(session.user.id, own.error);
  const mine = (own.data ?? []).find((row) => row.student_id === studentId);
  if (!mine) return json({ ok: false, error: NOT_YOURS }, 404);

  const body = await readBody(req);
  if (body.step !== "send" && body.step !== "check" && body.step !== "remove") return json({ ok: false, error: "That can't be done here." }, 400);
  const who = body.who;
  if (!isId(who)) return answer(NO_WHO);
  let outcome: ContactEmailOutcome;
  if (body.step === "send") {
    if (typeof body.email !== "string" || body.email.length > LONGEST) return answer({ ok: false, error: R.invalid, status: 400, field: "email" });
    const parents = await session.supabase.rpc("child_family_contacts", { p_student: studentId });
    // The name only shapes the email's greeting: it still goes without it.
    if (parents.error) console.error("[parent/children/:id/details/email] reading the parent's name failed:", parents.error.code);
    const picked = (parents.data ?? []).find((p) => p.guardian_id === who);
    // Not one of the child's parents any more: asked again before anything is emailed.
    if (!parents.error && !picked) return answer(NO_WHO);
    outcome = await askContactEmailCode({
      userId: session.user.id,
      studentId,
      email: body.email,
      name: picked?.full_name ?? "",
      school: mine.school_name,
    });
  } else if (body.step === "check") {
    const earlier = await earlierContactEmail(session, studentId, mine.school_id);
    outcome = await checkContactEmailCode({ userId: session.user.id, studentId, who, code: body.code });
    if (outcome.ok && !(await tellContactEmailChanged({ signInEmail: session.user.email ?? null, earlier, now: outcome.email, school: mine.school_name }))) {
      const undone = await session.supabase.rpc("family_clear_contact_email", { p_student: studentId, p_who: who });
      if (undone.error) console.error("[parent/children/:id/details/email] taking back a change nobody was told of failed:", undone.error.code, undone.error.message);
      outcome = { ok: false, error: undone.error ? R.failed : R.untold, status: 502, field: null };
    }
  } else {
    const earlier = await earlierContactEmail(session, studentId, mine.school_id);
    const { error } = await session.supabase.rpc("family_clear_contact_email", { p_student: studentId, p_who: who });
    if (!error) {
      outcome = { ok: true, email: null };
      // Nothing to remove, nothing to tell. One that couldn't be told stays removed: Rahat's emails go to the sign-in address.
      if (earlier !== null) await tellContactEmailChanged({ signInEmail: session.user.email ?? null, earlier, now: null, school: mine.school_name });
    }
    else if (error.hint === "who") outcome = NO_WHO;
    else if (error.code === "42501") outcome = { ok: false, error: R.notFamily, status: 409, field: null };
    else {
      console.error("[parent/children/:id/details/email] removing failed:", error.code, error.message);
      outcome = { ok: false, error: R.failed, status: 502, field: null };
    }
  }
  if (!outcome.ok && outcome.status === 502) limiter.forget(session.user.id);
  return answer(outcome);
}

/**
 * The caller's contact email before a change, read as their own page reads it;
 * null when there is none, undefined when it couldn't be read, which only
 * means the earlier address isn't told.
 */
async function earlierContactEmail({ supabase, user }: ApiSession, studentId: string, schoolId: string): Promise<string | null | undefined> {
  const [me, parents] = await Promise.all([
    supabase.from("guardians").select("id").eq("user_id", user.id).eq("school_id", schoolId).maybeSingle(),
    supabase.rpc("child_family_contacts", { p_student: studentId }),
  ]);
  const row = (parents.data ?? []).find((p) => p.guardian_id === me.data?.id);
  if (me.error || parents.error || !row) {
    console.error("[parent/children/:id/details/email] reading the earlier contact email failed:", me.error?.code ?? parents.error?.code ?? "no row");
    return undefined;
  }
  return row.contact_email;
}

function answer(outcome: ContactEmailOutcome) {
  if (outcome.ok) return json({ ok: true, email: outcome.email });
  return json({ ok: false, error: outcome.error, field: outcome.field }, outcome.status);
}

/** Never the family's fault, so the rate slot goes back. */
function failed(userId: string, error: unknown) {
  limiter.forget(userId);
  console.error("[parent/children/:id/details/email] reading the family's children failed:", error);
  return json({ ok: false, error: R.failed }, 502);
}
