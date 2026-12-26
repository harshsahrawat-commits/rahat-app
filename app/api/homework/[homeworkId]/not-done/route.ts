import { NextResponse } from "next/server";
import { markHomeworkNotDone } from "@/app/actions/homework";

export const runtime = "nodejs";

/**
 * POST /api/homework/[homeworkId]/not-done — one tap on "Not done" beside a
 * child, `{ school, studentId, notDone }`.
 *
 * It is an address of its own because a teacher taps and goes on: Next.js
 * sends a server action to whatever page the browser is on by then, and drops
 * it there (#1633, lib/documents/leaving-send.ts). The tap is the server
 * action's (app/actions/homework.ts), which checks who is signed in and what
 * they may mark, so there is one set of rules; middleware refuses a request
 * sent from another site.
 *
 * A mark that is kept is answered with the server's moment, `at`, so the list
 * knows whether a page was drawn before it (app/[school]/homework/marks.ts).
 */
export async function POST(req: Request, { params }: { params: Promise<{ homeworkId: string }> }) {
  const { homeworkId } = await params;
  const tap = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const { school, studentId, notDone } = tap ?? {};
  if (typeof school !== "string" || typeof studentId !== "string" || typeof notDone !== "boolean") {
    return json({ ok: false, error: "invalid_request" }, 400);
  }
  const result = await markHomeworkNotDone(school, { homeworkId, studentId, notDone });
  return json(result.ok ? { ...result, at: Date.now() } : result);
}

function json(payload: unknown, status = 200) {
  return NextResponse.json(payload, { status, headers: { "Cache-Control": "no-store" } });
}
