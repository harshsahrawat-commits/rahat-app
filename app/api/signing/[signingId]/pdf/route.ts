import { NextResponse } from "next/server";
import { resolveApiSession } from "@/lib/supabase/api-session";
import { createAdminClient } from "@/lib/supabase/admin";
import { createRateLimiter } from "@/lib/rate-limit";
import { attachmentHeader } from "@/lib/documents/print/downloads";
import { WORKSPACE_BUCKET } from "@/lib/documents/rules";
import { readSigning } from "@/lib/documents/signing/signing";
import { DOWNLOAD_WORDS as words } from "@/lib/documents/words";
import { isUuid } from "@/lib/school/sessions";

export const runtime = "nodejs";

// One person's downloads, kept to a steady pace, as the Workspace's are.
const limiter = createRateLimiter({ windowMs: 60_000, max: 30 });

/**
 * GET /api/signing/<id>/pdf — a document being signed, as its newest bytes
 * stand: the PDF printed when it was sent, with each signature given so far
 * appended, and the certificate of completion once it is complete (the
 * signing tail's S2). The signing page shows it inside Rahat; ?download=1
 * saves it instead.
 *
 * The signing is read through the caller's own client (signing_page()), so
 * the database decides who may have it: its sender, its signers, and whoever
 * may read the issue. Only then is the file fetched from the private bucket
 * with the secret key.
 */
export async function GET(req: Request, { params }: { params: Promise<{ signingId: string }> }) {
  const session = await resolveApiSession(req);
  if (!session) return problem(words.signIn, 401);

  const { signingId } = await params;
  if (!isUuid(signingId)) return problem(words.gone, 400);

  const limit = limiter.check(session.user.id);
  if (!limit.ok) return problem(words.tooMany, 429, { "Retry-After": String(Math.max(1, Math.ceil(limit.retryAfterMs / 1000))) });

  let path: string;
  let name: string;
  try {
    const signing = await readSigning(session.supabase, signingId.toLowerCase());
    if (!signing?.latestPath) return problem(words.gone, 404);
    path = signing.latestPath;
    name = `${signing.number.replaceAll("/", "-")} ${signing.title}.pdf`;
  } catch (error) {
    limiter.forget(session.user.id);
    console.error("[signing/pdf] read failed:", error);
    return problem(words.failed, 502);
  }

  const got = await createAdminClient().storage.from(WORKSPACE_BUCKET).download(path);
  if (got.error || !got.data) {
    console.error("[signing/pdf] fetching the file failed:", got.error);
    return problem(words.failed, 502);
  }
  const download = new URL(req.url).searchParams.get("download") === "1";
  return new Response(await got.data.arrayBuffer(), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": download ? attachmentHeader(name) : "inline",
      "Cache-Control": "private, no-store",
    },
  });
}

/** A refusal the page shows as it is; about one person's document, so never cached. */
function problem(error: string, status: number, headers: Record<string, string> = {}) {
  return NextResponse.json({ ok: false, error }, { status, headers: { "Cache-Control": "private, no-store", ...headers } });
}
