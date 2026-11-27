import { createHash } from "node:crypto";
import { CASE_COPY } from "@/app/team/[school]/case-view";
import { LIST_COPY } from "@/app/team/[school]/list-copy";
import { caseRows } from "@/lib/adapting/case-db";
import { isCaseId } from "@/lib/adapting/case-entry";
import { listRequest } from "@/lib/adapting/case-reading";
import { keptAsk, keptListProposal, LIST_FILES } from "@/lib/adapting/list-proposals";
import { proposeList } from "@/lib/adapting/propose-lists";
import { WORKSPACE_BUCKET } from "@/lib/documents/rules";
import { createRateLimiter } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveApiSession } from "@/lib/supabase/api-session";

export const runtime = "nodejs";
// A student list of ten thousand rows is opened and read again for each file.
export const maxDuration = 60;

// Each download opens the list's file and reads it again, so a member's are kept few.
const limiter = createRateLimiter({ windowMs: 60_000, max: 20 });

const words = LIST_COPY.download;

/**
 * GET /api/team/readings/<proposal>/<kind>?case=<id>: one import file of a
 * staff list's or a student list's reading (docs/adapting-plan.md, section
 * 5.2, step 2; pull request A4), for a member of the Rahat team: `staff`,
 * or `classes`, `sections`, `children`, `places`, `guardians` and
 * `guardian_links`, each as JSON Lines in Rahat's import format
 * (docs/school-import-format.md).
 *
 * A reading keeps no copy of a list's records, only how the list was read
 * and the fingerprint of each import file. So the file is made here
 * each time: the list's own file is fetched from the case's folder, checked
 * against the fingerprint the case recorded, and read again with the
 * answers the reading was made with. What comes out is sent only when every
 * file's fingerprint is the one the reading holds: what a member downloads
 * is what was checked, or nothing.
 *
 * The case is read through the caller's own sign-in, so the database
 * decides who may have it (lib/adapting/case-db.ts); the secret key only
 * fetches the bytes the case itself recorded. Anyone not on the Rahat team
 * is told the page doesn't exist (the owner's decisions 8 and 18). Nothing
 * is loaded into a school from here.
 */
export async function GET(req: Request, { params }: { params: Promise<{ proposalId: string; file: string }> }) {
  const session = await resolveApiSession(req);
  if (!session) return problem(CASE_COPY.refusals.signIn, 401);

  const { proposalId, file: name } = await params;
  const caseId = new URL(req.url).searchParams.get("case") ?? "";
  if (!isCaseId(proposalId) || !isCaseId(caseId)) return problem(CASE_COPY.refusals.notFound, 404);

  const limit = limiter.check(session.user.id);
  if (!limit.ok) return problem(words.tooMany, 429, { "Retry-After": String(Math.max(1, Math.ceil(limit.retryAfterMs / 1000))) });

  let kept: NonNullable<ReturnType<typeof keptListProposal>>;
  let stored: { storage_path: string; content_type: string; sha256: string };
  try {
    const onTeam = await session.supabase.rpc("is_rahat_team");
    if (onTeam.error) throw onTeam.error;
    if (onTeam.data !== true) return problem(CASE_COPY.refusals.notFound, 404);
    const of = caseId.toLowerCase();
    const [proposals, sources, files] = await Promise.all([
      caseRows(session.supabase, "case_proposals", of),
      caseRows(session.supabase, "case_sources", of),
      caseRows(session.supabase, "case_files", of),
    ]);
    if (proposals.error) throw proposals.error;
    if (sources.error) throw sources.error;
    if (files.error) throw files.error;
    const proposal = proposals.data.find((p) => p.id === proposalId.toLowerCase());
    if (!proposal) return problem(words.gone, 404);
    // A reading set aside is not the one in use: nothing is made from it, as nothing is applied from it.
    if (proposal.removed_at !== null) return problem(words.setAside, 409);
    const list = keptListProposal(proposal.kind, proposal.body);
    if (!list || !(LIST_FILES[list.kind] as readonly string[]).includes(name)) return problem(words.notAList, 404);
    // Nothing is made from a source marked removed, as nothing is read from one.
    const source = sources.data.find((s) => s.id === proposal.source_id);
    const own = files.data.filter((f) => f.source_id === proposal.source_id);
    if (!source || source.removed_at !== null || own.length !== 1) return problem(words.noFile, 404);
    kept = list;
    stored = own[0]!;
  } catch (error) {
    limiter.forget(session.user.id);
    console.error("[team/readings] read failed:", error);
    return problem(words.failed, 502);
  }

  let bytes: Buffer;
  try {
    const got = await createAdminClient().storage.from(WORKSPACE_BUCKET).download(stored.storage_path);
    if (got.error || !got.data) throw got.error ?? new Error("no bytes");
    bytes = Buffer.from(await got.data.arrayBuffer());
  } catch (error) {
    console.error("[team/readings] fetching the list failed:", error);
    return problem(words.fetch, 502);
  }
  if (createHash("sha256").update(bytes).digest("hex") !== stored.sha256) {
    console.error("[team/readings] a stored list no longer carries the fingerprint the case recorded");
    return problem(words.changed, 409);
  }

  // The answers come back from the case's own JSON, so they are checked again as when they were first sent.
  const ask = keptAsk(kept);
  if (!ask) return problem(words.differs, 409);
  const fetched = { contentType: stored.content_type, bytes };
  const made = await proposeList(listRequest(ask, fetched));
  if (!made.ok) return made.reason === "failed" ? problem(words.failed, 502) : problem(words.differs, 409);
  const same = made.proposal.files.length === kept.files.length && made.proposal.files.every((f, i) => f.name === kept.files[i]!.name && f.count === kept.files[i]!.count && f.sha256 === kept.files[i]!.sha256);
  const text = made.files.find((f) => f.name === name)?.text;
  if (!same || text === undefined) return problem(words.differs, 409);

  return new Response(text, {
    status: 200,
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}.jsonl"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

/** A refusal, as plain words: the link opens in a new tab, so this is what the member reads there. About one case, so never cached. */
function problem(error: string, status: number, headers: Record<string, string> = {}) {
  return new Response(error, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store", ...headers } });
}
