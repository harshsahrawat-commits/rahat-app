import { createHash } from "node:crypto";
import { strToU8, zipSync } from "fflate";
import { CASE_COPY } from "@/app/team/[school]/case-view";
import { READ_COPY } from "@/app/team/[school]/reading-copy";
import { caseRows } from "@/lib/adapting/case-db";
import { isCaseId } from "@/lib/adapting/case-entry";
import { keptProposal, proposeRequest, type FetchedFile } from "@/lib/adapting/case-reading";
import { staffListFiles, type StaffListProposal, type StudentListProposal } from "@/lib/adapting/list-proposals";
import { readList } from "@/lib/adapting/propose";
import { WORKSPACE_BUCKET } from "@/lib/documents/rules";
import { createRateLimiter } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveApiSession } from "@/lib/supabase/api-session";
import { onTeamWithCode } from "@/lib/supabase/team-code-step";

export const runtime = "nodejs";
// A student list of ten thousand children is read again from its file here, which takes a few seconds.
export const maxDuration = 60;

// One member's downloads, kept to a steady pace: each one reads a whole list.
const limiter = createRateLimiter({ windowMs: 60_000, max: 20 });

const words = READ_COPY.download;

/**
 * GET /api/team/readings/<proposal>?case=<id>: the records of a staff
 * list's or a student list's reading in a school's case file, in Rahat's
 * import format (docs/school-import-format.md), as one .zip of .jsonl files
 * for the school's package (docs/adapting-plan.md, section 5.2, step 2;
 * pull request A4). For a member of the Rahat team only.
 *
 * A staff list's records are kept in its reading, and come from there. A
 * student list's are not (ten thousand children would not fit), so they are
 * made again here from the file the case keeps whole, with the answers the
 * reading was made with, and served only when they carry the fingerprint
 * the reading kept: what is downloaded is what the Rahat team checked, or
 * nothing.
 *
 * The case is read through the caller's own sign-in, so the database decides
 * who may have it (only the Rahat team's functions read a case,
 * lib/adapting/case-db.ts); the secret key touches storage alone, to fetch
 * the file the case itself recorded, whose bytes must carry its recorded
 * fingerprint. Anyone else, a school's admin and principal included, is told
 * the page doesn't exist (the owner's decisions 8 and 18). Nothing is saved.
 */
export async function GET(req: Request, { params }: { params: Promise<{ proposalId: string }> }) {
  const session = await resolveApiSession(req);
  if (!session) return problem(CASE_COPY.refusals.signIn, 401);

  const { proposalId } = await params;
  const caseParam = new URL(req.url).searchParams.get("case") ?? "";
  if (!isCaseId(proposalId) || !isCaseId(caseParam)) return problem(CASE_COPY.refusals.notFound, 404);
  const caseId = caseParam.toLowerCase();

  const limit = limiter.check(session.user.id);
  if (!limit.ok) return problem(words.tooMany, 429, { "Retry-After": String(Math.max(1, Math.ceil(limit.retryAfterMs / 1000))) });

  let proposal: StaffListProposal | StudentListProposal;
  let pages: { storage_path: string; content_type: string; sha256: string }[];
  try {
    const onTeam = await onTeamWithCode(session.supabase, session.token);
    if (onTeam.error) throw onTeam.error;
    if (onTeam.data !== true) return problem(CASE_COPY.refusals.notFound, 404);
    const [proposals, sources, files] = await Promise.all([
      caseRows(session.supabase, "case_proposals", caseId),
      caseRows(session.supabase, "case_sources", caseId),
      caseRows(session.supabase, "case_files", caseId),
    ]);
    if (proposals.error) throw proposals.error;
    if (sources.error) throw sources.error;
    if (files.error) throw files.error;
    const row = proposals.data.find((p) => p.id === proposalId.toLowerCase());
    if (!row) return problem(words.gone, 404);
    if (row.kind !== "staff_list" && row.kind !== "student_list") return problem(words.notAList, 404);
    // What is downloaded is the reading in use: one a later reading set aside is not.
    if (row.removed_at !== null) return problem(words.setAside, 409);
    const source = sources.data.find((s) => s.id === row.source_id);
    if (!source) return problem(words.gone, 404);
    if (source.removed_at !== null) return problem(words.removed, 409);
    const kept = keptProposal(row.kind, row.body);
    if (!kept || (kept.kind !== "staff_list" && kept.kind !== "student_list")) {
      console.error("[team/readings] a kept list's reading could not be read back:", row.id);
      return problem(words.failed, 502);
    }
    proposal = kept;
    pages = files.data.filter((f) => f.source_id === source.id).sort((a, b) => (a.part_no ?? 0) - (b.part_no ?? 0));
  } catch (error) {
    limiter.forget(session.user.id);
    console.error("[team/readings] read failed:", error);
    return problem(words.failed, 502);
  }

  let files: Record<string, string>;
  if (proposal.kind === "staff_list") {
    files = staffListFiles(proposal.records);
  } else {
    const page = pages[0];
    if (pages.length !== 1 || !page) return problem(words.changed, 409);
    let bytes: Buffer;
    try {
      const got = await createAdminClient().storage.from(WORKSPACE_BUCKET).download(page.storage_path);
      if (got.error || !got.data) throw got.error ?? new Error("no bytes");
      bytes = Buffer.from(await got.data.arrayBuffer());
    } catch (error) {
      console.error("[team/readings] fetching the list failed:", error);
      return problem(words.failed, 502);
    }
    if (createHash("sha256").update(bytes).digest("hex") !== page.sha256) {
      console.error("[team/readings] a stored list no longer carries the fingerprint the case recorded:", proposalId);
      return problem(words.fileChanged, 409);
    }
    const file: FetchedFile = { contentType: page.content_type, bytes };
    const request = proposeRequest({ reader: "student_list", session: proposal.session, answers: proposal.answers }, [file]);
    if (request.reader !== "student_list") return problem(words.failed, 502);
    const read = await readList(request);
    if (!read.ok || read.proposal.kind !== "student_list") {
      console.error("[team/readings] reading the list again failed:", read.ok ? "not a student list" : read.reason);
      return problem(words.changed, 409);
    }
    if (read.proposal.fingerprint !== proposal.fingerprint) return problem(words.changed, 409);
    files = read.files;
  }

  const zipped = zipSync(Object.fromEntries(Object.entries(files).map(([name, text]) => [name, strToU8(text)])));
  const name = proposal.kind === "staff_list" ? "staff-list-records.zip" : `student-list-records-${proposal.session.name.replace(/[^A-Za-z0-9-]+/g, "-")}.zip`;
  return new Response(Buffer.from(zipped), {
    status: 200,
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

/** A refusal, as plain words: the download opens as a page of its own, so this is what the member reads there. About one case's reading, so never cached. */
function problem(error: string, status: number, headers: Record<string, string> = {}) {
  return new Response(error, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store", ...headers } });
}
