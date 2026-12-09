import { NextResponse } from "next/server";
import { readRegisterAccess } from "../../../../[school]/classes/register-download-access";
import { parseMonth } from "@/lib/attendance/month-register";
import { printableRegister, registerFileName, registerWorkbook } from "@/lib/attendance/month-register-files";
import { readMonthRegister } from "@/lib/attendance/month-register-read";
import { isRegisterKind, mayDownloadRegister, REGISTER_DOWNLOAD_FIELDS as FIELDS, REGISTER_DOWNLOAD_WORDS as words } from "@/lib/attendance/register-download";
import { attachmentHeader, DOWNLOAD_KINDS } from "@/lib/documents/print/downloads";
import { printPdf } from "@/lib/documents/print/pdf";
import { createRateLimiter } from "@/lib/rate-limit";
import { staffActorAt } from "@/lib/school/staff-actor";
import { isUuid } from "@/lib/school/sessions";
import { resolveApiSession } from "@/lib/supabase/api-session";

export const runtime = "nodejs";
// A cold function unpacks Chromium (about three seconds) before the first print,
// and a print is tried twice, so the route keeps Vercel's default of five minutes,
// as the payslip's PDF does.
export const maxDuration = 300;

// Printing starts a browser tab, so one person's downloads are kept to a
// steady pace, as the payslips' and the Workspace's are.
const limiter = createRateLimiter({ windowMs: 60_000, max: 30 });

/**
 * GET /api/sections/<Section id>/attendance-register?school=<school id>&month=2026-11&as=pdf|xlsx
 * — one month of a Section's attendance register as a PDF or an Excel file
 * (audit F-169; Harsh, 5 December 2026): a row for each child, a column for
 * each school day with that day's mark, and each child's totals.
 *
 * Who may: the Section's Class teacher, the principal, the admin and the
 * office (mayDownloadRegister says exactly who, lib/attendance/register-download.ts).
 * The rule is asked here before anything is read, because teachers read every
 * Section's marks and the database alone would let Mr Dev (teacher; Maths,
 * Class 6) download 3-A's. What is read, it reads through the caller's own
 * client, so the database still decides which children and marks come back.
 * Nothing is stored: each download is made afresh from the register.
 */
export async function GET(req: Request, { params }: { params: Promise<{ sectionId: string }> }) {
  const session = await resolveApiSession(req);
  if (!session) return problem(words.signIn, 401);

  const { sectionId } = await params;
  const query = new URL(req.url).searchParams;
  const schoolId = query.get(FIELDS.school);
  if (!isUuid(sectionId) || !schoolId || !isUuid(schoolId)) return problem(words.gone, 404);
  const month = parseMonth(query.get(FIELDS.month));
  if (!month) return problem(words.chooseMonth, 400);
  const kind = query.get(FIELDS.kind);
  if (!isRegisterKind(kind)) return problem(words.kind, 400);

  const limit = limiter.check(session.user.id);
  if (!limit.ok) {
    return problem(words.tooMany, 429, { "Retry-After": String(Math.max(1, Math.ceil(limit.retryAfterMs / 1000))) });
  }

  let printed;
  try {
    const found = await staffActorAt(session.supabase, session.user.id, { id: schoolId.toLowerCase() });
    if (!found.ok) {
      if (found.refusal === "try_again") throw new Error("could not read the person's staff row");
      return problem(found.refusal === "sign_in" ? words.signIn : words.notYours, found.refusal === "sign_in" ? 401 : 403);
    }
    const { actor } = found;
    // Asked before anything of the register is read: the database alone would let a teacher read any Section's marks.
    if (!mayDownloadRegister(await readRegisterAccess(actor), sectionId.toLowerCase())) return problem(words.notYours, 403);

    const read = await readMonthRegister(actor.supabase, actor.schoolId, sectionId.toLowerCase(), month);
    if (!read.ok) return read.why === "gone" ? problem(words.gone, 404) : problem(words.chooseMonth, 400);
    printed = read.printed;
  } catch (error) {
    limiter.forget(session.user.id);
    console.error("[sections/attendance-register] read failed:", error);
    return problem(words.failed, 502);
  }

  try {
    const bytes = kind === "pdf" ? await printPdf(await printableRegister(printed)) : await registerWorkbook(printed);
    return new Response(new Uint8Array(bytes), {
      status: 200,
      headers: {
        "Content-Type": DOWNLOAD_KINDS[kind].type,
        "Content-Disposition": attachmentHeader(registerFileName(printed, kind)),
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    console.error("[sections/attendance-register] making the file failed:", error);
    return problem(words.failed, 502);
  }
}

/** A refusal the browser shows as it is; about children, so never cached. */
function problem(error: string, status: number, headers: Record<string, string> = {}) {
  return NextResponse.json({ ok: false, error }, { status, headers: { "Cache-Control": "private, no-store", ...headers } });
}
