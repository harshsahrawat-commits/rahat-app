import { NextResponse } from "next/server";
import { lockWorkspaceDocument, saveWorkspaceDocument, unlockWorkspaceDocument } from "@/app/actions/documents";

export const runtime = "nodejs";

/**
 * POST /api/documents/[documentId]/editing — what the editor sends while a
 * person types in a Workspace document: `{ school, op }`, where `op` is
 * "save" (with `seenVersion`, `body`, `name`), "lock" or "unlock".
 *
 * It is an address of its own because the last save often leaves the browser
 * after the page has (lib/documents/leaving-send.ts). Each op is the server
 * action of the same name (app/actions/documents.ts), which checks who is
 * signed in and what they may do, so there is one set of rules; middleware
 * refuses a request sent from another site.
 */
export async function POST(req: Request, { params }: { params: Promise<{ documentId: string }> }) {
  const { documentId } = await params;
  const input = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const school = typeof input?.school === "string" ? input.school : "";

  if (school && input?.op === "save") {
    const { seenVersion, body, name } = input as { seenVersion: number; body: unknown; name?: string | null };
    return json(await saveWorkspaceDocument(school, { documentId, seenVersion, body, name }));
  }
  if (school && input?.op === "lock") return json(await lockWorkspaceDocument(school, { documentId }));
  if (school && input?.op === "unlock") return json(await unlockWorkspaceDocument(school, { documentId }));
  return json({ ok: false, error: "invalid_request" }, 400);
}

function json(payload: unknown, status = 200) {
  return NextResponse.json(payload, { status, headers: { "Cache-Control": "no-store" } });
}
