import { NextResponse } from "next/server";
import { resolveApiSession } from "@/lib/supabase/api-session";
import { createRateLimiter } from "@/lib/rate-limit";
import { addedFilesOf } from "@/lib/notices/added-files";
import { familyNotices } from "@/lib/notices/parent-items";
import { familyCarries } from "@/lib/documents/signing/family-items";

export const runtime = "nodejs";

// Opened from a list or the bell, once per notice per visit, and once more
// after Done.
const limiter = createRateLimiter({ windowMs: 60_000, max: 60 });

/** The same answer for a notice that is someone else's and one that never existed. */
const NOT_YOURS = "That notice wasn't sent to your family.";

/**
 * GET /api/parent/notices/[noticeId] — one notice the school sent the family,
 * for its page (app/parent/(family)/notices/[noticeId]): its words, from whom,
 * to whom and when, its deadline, how urgent it is, which of the children it
 * reached, and whether a parent has pressed Done on it
 * (lib/notices/parent-items.ts); reading it stores nothing (audit F-076). A withdrawn notice answers that it was
 * withdrawn, without its text.
 *
 * Beside it, `carries`: for each of the children it reached, what it asks of
 * the family beyond its words (the signing tail's S4 and S6;
 * lib/documents/signing/family-items.ts): the issued document it carries,
 * whether the family signs it and how far they are, and the file it asks
 * for. Empty for a notice that carries nothing. Where any file is kept is
 * never in the answer. And `photo`: while a form is still to sign, whether
 * the parent keeps a photo of their signature at the notice's school (My
 * details), so the signing card can offer to place it.
 *
 * And `files`: the PDFs and photos its sender added, such as a form the
 * school also gave out on paper (lib/notices/added-files.ts), each opened at
 * ./added-files/[fileId]. None for a withdrawn notice, whose text is gone too.
 *
 * Read through `parent_notices()`, which gives the caller only the notices
 * that reached a child they have confirmed (migration 20261029180000), so a
 * member of staff, a parent of another family and a made-up id are all
 * answered with the same 404: whether the notice exists is not this
 * endpoint's to say.
 */
export async function GET(req: Request, { params }: { params: Promise<{ noticeId: string }> }) {
  const session = await resolveApiSession(req);
  if (!session) {
    return json({ ok: false, error: "Sign in again." }, 401);
  }

  const limit = limiter.check(session.user.id);
  if (!limit.ok) {
    const retryAfterSec = Math.max(1, Math.ceil(limit.retryAfterMs / 1000));
    return json({ ok: false, error: "Too many at once. Wait a moment." }, 429, {
      "Retry-After": String(retryAfterSec),
    });
  }

  const { noticeId } = await params;
  // A malformed id would make the comparison below meaningless; it is answered like a stranger's.
  if (!isUuid(noticeId)) {
    return json({ ok: false, error: NOT_YOURS }, 404);
  }

  const [sent, items] = await Promise.all([session.supabase.rpc("parent_notices"), session.supabase.rpc("family_notice_items")]);
  if (sent.error) return failed(session.user.id, sent.error);
  if (items.error) return failed(session.user.id, items.error);
  const rows = (sent.data ?? []).filter((r) => r.notice_id.toLowerCase() === noticeId.toLowerCase());
  if (rows.length === 0) {
    return json({ ok: false, error: NOT_YOURS }, 404);
  }

  // The children's names, for "For Aarav and Riya"; the same order as the family list.
  const students = await session.supabase
    .from("students")
    .select("id, full_name")
    .in("id", [...new Set(rows.map((r) => r.student_id))])
    .is("archived_at", null)
    .order("full_name", { ascending: true });
  if (students.error) return failed(session.user.id, students.error);

  const notice = familyNotices(rows, new Map((students.data ?? []).map((s) => [s.id, s.full_name])))[0];
  if (!notice) {
    return json({ ok: false, error: NOT_YOURS }, 404);
  }
  const carries = notice.withdrawnAt ? [] : familyCarries(items.data ?? [], notice.id);
  const photo = carries.some((c) => c.sign && !c.sign.completedAt) ? await keepsPhoto(session.supabase, notice.schoolId) : false;
  const files = notice.withdrawnAt ? { data: [], error: null } : await addedFilesOf(session.supabase, notice.id);
  if (files.error) return failed(session.user.id, files.error);
  return json({ ok: true, notice, carries, photo, files: files.data ?? [] });
}

type Client = NonNullable<Awaited<ReturnType<typeof resolveApiSession>>>["supabase"];

/**
 * Whether the parent keeps a photo of their signature at the school, by their
 * own read (my_signature_image()). Placing it is optional, so a failed read
 * offers nothing rather than losing the notice: the typed name still signs.
 */
async function keepsPhoto(db: Client, schoolId: string): Promise<boolean> {
  const { data, error } = await db.rpc("my_signature_image", { p_school_id: schoolId });
  if (error) {
    console.error("[parent/notices/:id] reading the signature photo failed:", error);
    return false;
  }
  return (data ?? []).length > 0;
}

/** A read failed: never the parent's fault, so the rate slot goes back. */
function failed(userId: string, error: unknown) {
  limiter.forget(userId);
  console.error("[parent/notices/:id] read failed:", error);
  return json({ ok: false, error: "Couldn't load right now. Try again in a moment." }, 502);
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(value: string): boolean {
  return UUID_RE.test(value);
}

/** Every parent response is private and uncacheable — one family's notices. */
function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store", ...headers },
  });
}
