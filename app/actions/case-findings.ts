"use server";

/**
 * Reading a document or a photo of a school's case file into findings, and
 * the Rahat team's corrections to them (capability 6; docs/adapting-plan.md,
 * section 5.2, step 3; pull request A5): the staff handbook, a circular, the
 * fee notice, a paper rota, a page of a register, read by the general reader
 * (lib/adapting/document-reader.ts) into one plain sentence each about how
 * the school works, with the page it is on, the document's own words and,
 * where Rahat was not sure, why.
 *
 * KEPT AS READ, CORRECTED BY HAND. Each finding goes into the case
 * (case_findings) the moment it is read, with the sentence and the kind as
 * Rahat read them. A member corrects one that is wrong in part, and the
 * database keeps Rahat's own words beside the correction and stamps who made
 * it; one that is wrong is struck out, kept and marked, and can be put back.
 * Read again, the new findings are kept and the earlier ones nobody
 * corrected are struck out; a corrected one stays, and is not brought back
 * beside its correction (lib/adapting/case-findings.ts).
 *
 * NOTHING AT THE SCHOOL CHANGES. The findings go into the week-two plan
 * (A11), applied only after the heads' go-ahead. What a document says is
 * information, never an instruction: the reader returns findings and can act
 * on nothing.
 *
 * WHO. As for every action on a case (lib/adapting/case-member.ts): the
 * signed-in person is read again, the database is asked whether they are on
 * the Rahat team, and anyone else is told the page doesn't exist.
 *
 * HOW. The case is read and written only through the team's functions as
 * the signed-in member (lib/adapting/case-db.ts). The secret key touches
 * storage alone, to fetch the files the case recorded, each checked against
 * its fingerprint (lib/adapting/case-source-files.ts).
 *
 * EVERY READING IS RECORDED (case_readings, reader "findings"), whether its
 * findings were kept or not, with the model and the tokens it used, for the
 * case's cost line. A file refused before it is sent (too many pages,
 * locked, no words) is not a reading and leaves no record.
 */

import { revalidatePath } from "next/cache";
import { READ_COPY } from "@/app/team/[school]/reading-copy";
import { caseAdd, caseChange, caseRows } from "@/lib/adapting/case-db";
import { isCaseId } from "@/lib/adapting/case-entry";
import { cleanCorrection, findingRows, findingsMisfit, findingsToStrike, NOT_A_SCHOOL_DOCUMENT, type CorrectionProblem } from "@/lib/adapting/case-findings";
import { findingsDocument } from "@/lib/adapting/case-findings-document";
import { caseMemberOfCase, failed, refreshCase, refuse, type CaseMember, type CaseRefusal } from "@/lib/adapting/case-member";
import { fetchCaseFiles } from "@/lib/adapting/case-source-files";
import { readCaseDocument } from "@/lib/adapting/document-reader";
import { createAdminClient } from "@/lib/supabase/admin";

const words = READ_COPY;
const f = READ_COPY.findings;

export type FindingField = "reader" | "sentence" | "kind";
type Refusal = CaseRefusal<FindingField>;
export type FindingResult<T = undefined> = { ok: true; value: T } | Refusal;

const done: FindingResult = { ok: true, value: undefined };

const CORRECTION_FIELD = { sentence: "sentence", sentenceLong: "sentence", kind: "kind" } as const satisfies Record<CorrectionProblem, FindingField>;

type Of = CaseMember & { caseId: string };

function refresh(m: Of, sourceId: string) {
  refreshCase(m.school.slug);
  revalidatePath(`/team/${m.school.slug}/sources/${sourceId}`);
}

/** What a new reading answers: how many findings it kept, and how many said again what the team had corrected. */
export type FindingsRead = { added: number; repeated: number; schoolDocument: boolean };

/**
 * Reads a document or a photo of the case into findings and keeps them, then
 * strikes out the earlier ones nobody corrected. The reading can take a
 * minute or two.
 */
export async function readCaseFindings(slug: string, input: { sourceId?: unknown }): Promise<{ ok: true; value: FindingsRead } | CaseRefusal<"reader">> {
  const sourceId = input?.sourceId;
  if (!isCaseId(sourceId)) return refuse(words.refusals.gone);
  const m = await caseMemberOfCase(slug);
  if (!m.ok) return m;

  const [sources, files] = await Promise.all([caseRows(m.supabase, "case_sources", m.caseId), caseRows(m.supabase, "case_files", m.caseId)]);
  if (sources.error) return failed("reading the case's sources", sources.error);
  if (files.error) return failed("reading the case's files", files.error);
  const source = sources.data.find((s) => s.id === sourceId.toLowerCase());
  if (!source) return refuse(words.refusals.gone);
  if (source.removed_at !== null) return refuse(words.refusals.removed);
  if (source.kind !== "document" && source.kind !== "photo") return refuse(words.refusals.note);
  const pages = files.data.filter((file) => file.source_id === source.id).sort((a, b) => (a.part_no ?? 0) - (b.part_no ?? 0));
  const misfit = findingsMisfit(pages.map((p) => ({ contentType: p.content_type, sizeBytes: p.size_bytes })));
  if (misfit) return refuse(f.misfit[misfit], "reader");

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch (error) {
    console.error("[case-findings] admin client unavailable:", error);
    return refuse(words.refusals.fetch);
  }
  const fetched = await fetchCaseFiles(admin, pages);
  if (fetched === "fetch") return refuse(words.refusals.fetch);
  if (fetched === "changed") return refuse(words.refusals.changed);
  const doc = await findingsDocument(fetched);
  if (!doc.ok) return refuse(doc.problem === "pages" ? f.problems.pages(doc.pages ?? 0) : f.problems[doc.problem], "reader");

  const read = await readCaseDocument(doc.doc);
  const reading = {
    case_id: m.caseId,
    school_id: m.school.id,
    source_id: source.id,
    reader: "findings",
    model: read.model ?? null,
    input_tokens: read.usage?.inputTokens ?? null,
    output_tokens: read.usage?.outputTokens ?? null,
  };
  const record = async (outcome: string, extra: { title?: string | null; cut_short?: boolean } = {}) => {
    const noted = await caseAdd(m.supabase, "case_readings", { ...reading, outcome, ...extra });
    if (noted.error) console.error("[case-findings] recording a reading did not save:", noted.error);
  };

  if (!read.ok) {
    await record(read.reason);
    refresh(m, source.id);
    return refuse(f.failures[read.reason] ?? f.failures.failed!, "reader");
  }
  const title = read.reading.title.slice(0, 300).trim() || null;
  if (!read.reading.isSchoolDocument) {
    // Nothing to keep, and nothing struck out: what was found before still stands.
    await record(NOT_A_SCHOOL_DOCUMENT, { title });
    refresh(m, source.id);
    return { ok: true, value: { added: 0, repeated: 0, schoolDocument: false } };
  }

  // The source's standing findings as they are now the model has answered, not
  // as they were when it was asked a minute or two ago: a correction a member
  // saved meanwhile is kept and not said again, and a reading that finished
  // meanwhile is struck out in its turn rather than left standing beside this one.
  const now = await caseRows(m.supabase, "case_findings", m.caseId);
  if (now.error) {
    console.error("[case-findings] reading the case's findings failed:", now.error);
    await record("not_kept", { title, cut_short: read.reading.cutShort });
    refresh(m, source.id);
    return refuse(f.errors.keep, "reader");
  }
  const earlier = now.data.filter((x) => x.source_id === source.id && x.struck_at === null);
  const { rows, repeated } = findingRows(read.reading.findings, earlier);
  const kept: string[] = [];
  // One at a time, in the document's order, so the case keeps them in that order.
  for (const row of rows) {
    const added = await caseAdd(m.supabase, "case_findings", {
      case_id: m.caseId,
      school_id: m.school.id,
      source_id: source.id,
      page: row.page,
      kind: row.kind,
      sentence: row.sentence,
      words: row.words,
      unsure: row.unsure,
      // Set from the sentence and the kind by the database itself (case_row_guard, keep); given here because the column must be filled.
      read_sentence: row.sentence,
      read_kind: row.kind,
    });
    if (added.error) {
      console.error("[case-findings] keeping a finding failed:", added.error);
      // Half a reading would read as the whole: what was kept of it is struck out, and the earlier findings still stand.
      const at = new Date().toISOString();
      for (const id of kept) {
        const struck = await caseChange(m.supabase, "case_findings", m.caseId, id, { struck_at: at });
        if (struck.error) console.error("[case-findings] striking out a half-kept reading failed:", struck.error);
      }
      await record("not_kept", { title, cut_short: read.reading.cutShort });
      refresh(m, source.id);
      return refuse(f.errors.keep, "reader");
    }
    kept.push(added.data.id);
  }
  await record("read", { title, cut_short: read.reading.cutShort });

  // Best effort: one left standing is still shown, and can be struck out by hand.
  const at = new Date().toISOString();
  for (const id of findingsToStrike(earlier)) {
    const struck = await caseChange(m.supabase, "case_findings", m.caseId, id, { struck_at: at });
    if (struck.error) console.error("[case-findings] striking out an earlier finding failed:", struck.error);
  }
  refresh(m, source.id);
  return { ok: true, value: { added: kept.length, repeated, schoolDocument: true } };
}

/** The finding and its source, for a change to it; or why it cannot be changed. */
async function findingToChange(m: Of, findingId: string): Promise<{ ok: true; finding: { id: string; source_id: string; sentence: string; kind: string; struck_at: string | null } } | Refusal> {
  const [findings, sources] = await Promise.all([caseRows(m.supabase, "case_findings", m.caseId), caseRows(m.supabase, "case_sources", m.caseId)]);
  if (findings.error) return failed("reading the case's findings", findings.error);
  if (sources.error) return failed("reading the case's sources", sources.error);
  const finding = findings.data.find((x) => x.id === findingId);
  if (!finding) return refuse(f.errors.gone);
  // Nothing read from a source marked removed is changed: the page offers no button, and nor does this.
  const source = sources.data.find((s) => s.id === finding.source_id);
  if (!source || source.removed_at !== null) return refuse(f.errors.sourceRemoved);
  return { ok: true, finding };
}

/**
 * Corrects a finding's sentence or its kind. The database keeps the sentence
 * and the kind as Rahat read them, and stamps who corrected it and when.
 * Saving what is already there changes nothing.
 */
export async function correctCaseFinding(slug: string, input: { findingId?: unknown; sentence?: unknown; kind?: unknown }): Promise<FindingResult> {
  if (!isCaseId(input?.findingId)) return refuse(f.errors.gone);
  const cleaned = cleanCorrection(input);
  if (!cleaned.ok) return refuse(f.errors[cleaned.problem], CORRECTION_FIELD[cleaned.problem]);
  const m = await caseMemberOfCase(slug);
  if (!m.ok) return m;
  const found = await findingToChange(m, input.findingId.toLowerCase());
  if (!found.ok) return found;
  const { finding } = found;
  if (finding.struck_at !== null) return refuse(f.errors.struck);
  if (finding.sentence === cleaned.sentence && finding.kind === cleaned.kind) return done;
  const changed = await caseChange(m.supabase, "case_findings", m.caseId, finding.id, { sentence: cleaned.sentence, kind: cleaned.kind });
  if (changed.error) return failed("correcting a finding", changed.error);
  if (changed.data === null) return refuse(f.errors.gone);
  refresh(m, finding.source_id);
  return done;
}

/** Strikes a finding out as wrong, or puts one back. It is kept either way; the database stamps who struck it. */
export async function markCaseFinding(slug: string, input: { findingId?: unknown; struck?: unknown }): Promise<FindingResult> {
  if (!isCaseId(input?.findingId) || typeof input.struck !== "boolean") return refuse(f.errors.gone);
  const m = await caseMemberOfCase(slug);
  if (!m.ok) return m;
  const found = await findingToChange(m, input.findingId.toLowerCase());
  if (!found.ok) return found;
  const { finding } = found;
  if ((finding.struck_at !== null) === input.struck) return done;
  const marked = await caseChange(m.supabase, "case_findings", m.caseId, finding.id, { struck_at: input.struck ? new Date().toISOString() : null });
  if (marked.error) return failed("marking a finding", marked.error);
  if (marked.data === null) return refuse(f.errors.gone);
  refresh(m, finding.source_id);
  return done;
}
