import { createRateLimiter } from "@/lib/rate-limit";
import { todayInIndia } from "@/lib/attendance/register";
import { checkRequest, isId, refusalFor, REQUEST_WORDS, sendArgs } from "@/lib/requests/compose";
import { childToWriteAbout, familyMe, familyQuietLine, parentJson as json, readBody, readFamily, readFamilyRequests } from "@/lib/requests/family";
import { resolveApiSession } from "@/lib/supabase/api-session";
import { readData } from "@/lib/supabase/read-guard";

export const runtime = "nodejs";

// Reading the list comes with every visit to Messages; sending is a tap.
const reads = createRateLimiter({ windowMs: 60_000, max: 60 });
const sends = createRateLimiter({ windowMs: 60_000, max: 10 });

const words = REQUEST_WORDS.errors;

/**
 * GET /api/parent/requests — the family's conversations with the school
 * (capability 3, R3; migration 20261110150000), across every school of the
 * parent's confirmed children: the ones a parent sent about a child, and the
 * ones the school sent to the child's family, open ones first, then the
 * newest. Each says which side the family is on. Any confirmed parent of
 * the child reads the family's, as one side; row-level security answers
 * which (requests_i_see()). A parent who also works at the school may read
 * more at work, and none of that is listed here (readFamilyRequests, #1942).
 *
 * POST /api/parent/requests — a parent writes to the school about one of
 * their children: to the child's Class teacher or a subject teacher, the
 * office, the principal, or another member of staff while the school allows
 * it (the address book, request_people()). Body: `{ requestKey, childId,
 * toKind: "staff" | "office", toStaffId?, title, body }`. The child's school
 * is the one the request goes to; send_request() checks the parent is the
 * child's confirmed parent and that the address book offers them the person,
 * and the same key sends once. A parent writes questions only, and never to
 * a family. The answer names whom it reached, and, sent inside quiet hours,
 * when they are likely to see it (`quiet`, lib/requests/family.ts). An
 * optional `kept` names the teacher's kept answer the question follows,
 * after "Not what you asked?" (R13): once the message has gone, the kept
 * answer's count goes up by one if it was the recipient's own, for the
 * child's Section or group (lib/requests/standing-reads.ts,
 * countNotWhatAsked); a count that fails is logged and the message stands.
 *
 * A failed read is a 502, never an empty list.
 */
export async function GET(req: Request) {
  const session = await resolveApiSession(req);
  if (!session) return json({ ok: false, error: words.signIn }, 401);
  const limit = reads.check(session.user.id);
  if (!limit.ok) return tooMany(limit.retryAfterMs);

  const family = await readFamily(session.supabase);
  if (!family.ok) return failed(reads, session.user.id, family.error, "list");
  try {
    const schools = [...new Set(family.children.map((c) => c.schoolId))];
    const requests = await readFamilyRequests(session.supabase, schools, familyMe(family.children));
    return json({ ok: true, today: todayInIndia(), requests });
  } catch (e) {
    return failed(reads, session.user.id, e, "list");
  }
}

export async function POST(req: Request) {
  const session = await resolveApiSession(req);
  if (!session) return json({ ok: false, error: words.signIn }, 401);
  const limit = sends.check(session.user.id);
  if (!limit.ok) return tooMany(limit.retryAfterMs);

  const body = await readBody(req);
  const requestKey = body.requestKey;
  const checked = checkRequest(
    { kind: "question", toKind: body.toKind, toStaffId: body.toStaffId ?? null, title: body.title, body: body.body, aboutStudentId: body.childId },
    "parent",
    todayInIndia(),
  );
  if (!checked.ok) return json({ ok: false, error: checked.error, ...(checked.field ? { field: checked.field } : {}) }, 400);
  if (!isId(requestKey)) return json({ ok: false, error: words.tryAgain }, 400);

  const family = await readFamily(session.supabase);
  if (!family.ok) return failed(sends, session.user.id, family.error, "send");
  const child = childToWriteAbout(family.children, checked.request.aboutStudentId);
  if (!child) return json({ ok: false, error: words.notParent, field: "about" }, 404);

  const { data, error } = await session.supabase.rpc("send_request", sendArgs(child.schoolId, requestKey, "parent", checked.request));
  if (error) {
    const said = refusalFor(error.hint);
    if (said) return json({ ok: false, ...said }, error.code === "42501" ? 403 : 409);
    if (error.code === "42501") return json({ ok: false, error: words.notParent }, 403);
    return failed(sends, session.user.id, error, "send");
  }
  const sent = data?.[0];
  if (!sent) return failed(sends, session.user.id, new Error("send_request answered no row"), "send");
  if (isId(body.kept)) {
    try {
      const [{ createAdminClient }, { countNotWhatAsked }] = await Promise.all([import("@/lib/supabase/admin"), import("@/lib/requests/standing-reads")]);
      if (await justSent(session.supabase, sent.request_id)) await countNotWhatAsked(session.supabase, createAdminClient(), {
        keptId: body.kept,
        schoolId: child.schoolId,
        childId: child.id,
        toStaffId: checked.request.toKind === "staff" ? checked.request.toStaffId : null,
      });
    } catch (e) {
      console.error("[parent/requests] couldn't count \"Not what you asked?\":", e);
    }
  }
  const quiet = await familyQuietLine(session.supabase, child.schoolId, new Date(), sent.recipient_name);
  return json({ ok: true, id: sent.request_id, recipientName: sent.recipient_name, recipientLabel: sent.recipient_label, quiet });
}

/**
 * The same key sends once, so a retry after a lost answer comes back with
 * the request sent the first time. Only a request sent in the last 15
 * seconds is counted, so a retry after a dropped connection, which comes
 * later than that, counts nothing more; a retry inside those seconds could
 * count once more, an error in the teacher's tally and nothing else.
 */
async function justSent(db: NonNullable<Awaited<ReturnType<typeof resolveApiSession>>>["supabase"], requestId: string): Promise<boolean> {
  const row = readData(await db.from("requests").select("sent_at").eq("id", requestId).maybeSingle());
  return !!row?.sent_at && Date.now() - new Date(row.sent_at).getTime() < 15_000;
}

function tooMany(retryAfterMs: number) {
  const retryAfterSec = Math.max(1, Math.ceil(retryAfterMs / 1000));
  return json({ ok: false, error: "Too many at once. Wait a moment." }, 429, { "Retry-After": String(retryAfterSec) });
}

/** A read or the write failed: never the parent's fault, so the rate slot goes back. */
function failed(limiter: ReturnType<typeof createRateLimiter>, userId: string, error: unknown, what: string) {
  limiter.forget(userId);
  console.error(`[parent/requests] ${what} failed:`, error);
  return json({ ok: false, error: words.tryAgain }, 502);
}
