import { NextResponse } from "next/server";
import { attachmentHeader, DOWNLOAD_KINDS, downloadName } from "@/lib/documents/print/downloads";
import { printPdf } from "@/lib/documents/print/pdf";
import { indianDay, payslipView } from "@/lib/pay/payslip";
import { payslipTitle, printablePayslip, type PrintedPayslip } from "@/lib/pay/print";
import { PAY_WORDS as words } from "@/lib/pay/words";
import { namesInMonth } from "@/lib/pay/salaries-reads";
import { createRateLimiter } from "@/lib/rate-limit";
import { isUuid } from "@/lib/school/sessions";
import { resolveApiSession } from "@/lib/supabase/api-session";
import { leaverSchoolName } from "@/lib/leaving/leaver-school";

export const runtime = "nodejs";
// A cold function unpacks Chromium (about three seconds) before the first print,
// and a print is tried twice, so the route keeps Vercel's default of five minutes,
// as the Calendar page states it.
export const maxDuration = 300;

// Printing starts a browser tab, so one person's downloads are kept to a
// steady pace, as the Workspace's downloads are.
const limiter = createRateLimiter({ windowMs: 60_000, max: 30 });

/**
 * GET /api/pay/<payslip id>/pdf — one version of one person's month as a
 * PDF payslip (docs/pay.md; group 2's salary flow, pull request 2), from the
 * payslip page's Download as PDF.
 *
 * The payslip is read through the caller's own client, so the database
 * decides who may download it exactly as it decides who may read it
 * (payslips_own_or_accounts_read): the employee it belongs to, while on the
 * staff, and whoever looks after salaries at that school; nobody else, and
 * a payslip the caller may not read answers as one that is not there.
 * Nothing is stored: each download is printed afresh from the saved row,
 * which is never changed (a correction is the next version). A version a
 * later correction replaced still prints, saying so on the page, since its
 * address may be kept from before the correction.
 */
export async function GET(req: Request, { params }: { params: Promise<{ payslipId: string }> }) {
  const session = await resolveApiSession(req);
  if (!session) return problem(words.signIn, 401);

  const { payslipId } = await params;
  if (!isUuid(payslipId)) return problem(words.gone, 404);

  const limit = limiter.check(session.user.id);
  if (!limit.ok) {
    return problem(words.tooMany, 429, { "Retry-After": String(Math.max(1, Math.ceil(limit.retryAfterMs / 1000))) });
  }

  let printed: PrintedPayslip;
  try {
    const slip = await session.supabase
      .from("payslips")
      .select("id, school_id, staff_id, month, version, paid_on, net, gross, deductions, lines, adds_up, sheet_code, created_at")
      .eq("id", payslipId)
      .maybeSingle();
    if (slip.error) throw slip.error;
    if (!slip.data) return problem(words.gone, 404);
    const row = slip.data;
    const [person, school, later, then] = await Promise.all([
      session.supabase.from("staff").select("full_name").eq("id", row.staff_id).eq("school_id", row.school_id).maybeSingle(),
      session.supabase.from("schools").select("name").eq("id", row.school_id).maybeSingle(),
      // The correction that replaced this version, if one has: an old
      // version's address still prints, so its PDF must say it is not the
      // payslip in force. Whoever may read this version may read its later ones.
      session.supabase
        .from("payslips")
        .select("created_at")
        .eq("school_id", row.school_id)
        .eq("staff_id", row.staff_id)
        .eq("month", row.month)
        .gt("version", row.version)
        .order("version", { ascending: true })
        .limit(1)
        .maybeSingle(),
      // An admin account handed on since names the person before on their own months (20261223150000).
      namesInMonth(session.supabase, row.school_id, row.month),
    ]);
    if (person.error) throw person.error;
    if (school.error) throw school.error;
    if (later.error) throw later.error;
    // In a leaver's last days the school's row is closed to them; their payslip still names the school.
    const schoolName = school.data?.name ?? (await leaverSchoolName(session.supabase, row.school_id));
    printed = {
      school: schoolName ?? "",
      person: then.get(row.staff_id)?.name ?? person.data?.full_name ?? "",
      view: payslipView(row),
      replacedOn: later.data ? indianDay(later.data.created_at) : null,
    };
  } catch (error) {
    limiter.forget(session.user.id);
    console.error("[pay/pdf] read failed:", error);
    return problem(words.failed, 502);
  }

  try {
    const bytes = await printPdf(await printablePayslip(printed));
    return new Response(new Uint8Array(bytes), {
      status: 200,
      headers: {
        "Content-Type": DOWNLOAD_KINDS.pdf.type,
        "Content-Disposition": attachmentHeader(downloadName(payslipTitle(printed), "pdf")),
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    console.error("[pay/pdf] printing failed:", error);
    return problem(words.failed, 502);
  }
}

/** A refusal the browser shows as it is; about one person's pay, so never cached. */
function problem(error: string, status: number, headers: Record<string, string> = {}) {
  return NextResponse.json({ ok: false, error }, { status, headers: { "Cache-Control": "private, no-store", ...headers } });
}
