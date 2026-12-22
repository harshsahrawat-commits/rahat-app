import { NextResponse } from "next/server";
import { saveReportCardDraft } from "@/app/actions/setup-layouts";

export const runtime = "nodejs";

/**
 * POST /api/documents/layouts/[layoutId]/draft — a report card's or school
 * document's draft, saved as the admin types: `{ school, body, keep }`.
 *
 * An address of its own because the last save often leaves the browser after
 * the page has (lib/documents/leaving-send.ts). It is saveReportCardDraft()
 * (app/actions/setup-layouts.ts), which checks that the caller is the
 * school's admin; middleware refuses a request sent from another site.
 */
export async function POST(req: Request, { params }: { params: Promise<{ layoutId: string }> }) {
  const { layoutId } = await params;
  const input = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (typeof input?.school !== "string" || !input.school) return json({ ok: false, error: "invalid_request" }, 400);
  return json(await saveReportCardDraft(input.school, { layoutId, body: input.body, keep: input.keep }));
}

function json(payload: unknown, status = 200) {
  return NextResponse.json(payload, { status, headers: { "Cache-Control": "no-store" } });
}
