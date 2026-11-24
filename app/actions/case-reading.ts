"use server";

/**
 * Reading a document or a photo that is in a school's case file with one of
 * Rahat's set-up readers, and keeping what it read in the case
 * (docs/adapting-plan.md, section 5.2, step 1; pull request A3). The readers
 * are the five that exist (lib/adapting/propose.ts): the year planner, the
 * timetable sheet, the report card and the school's other documents, the
 * letterhead and the salary sheet; and, since A4 (step 2), the school's
 * staff list and student list, read by code with the Rahat team's answers
 * (lib/adapting/list-proposals.ts). A timetable is told the staff of the
 * staff list in use, and a planner the Classes of the student list in use,
 * where the case holds them.
 *
 * NOTHING AT THE SCHOOL CHANGES. A reading is kept in the case as a
 * proposal, and the school's own set-up is touched only when the week-two
 * plan is applied after the heads' go-ahead (A12). A proposal never changes
 * once kept: read again, the new one is kept and the old one is marked
 * removed, never deleted.
 *
 * WHO. As for every action on a case (lib/adapting/case-member.ts): the
 * signed-in person is read again, the database is asked whether they are on
 * the Rahat team, and anyone else is told the page doesn't exist.
 *
 * HOW. The case is read and written only through the team's functions as
 * the signed-in member (lib/adapting/case-db.ts). The secret key touches
 * storage alone: it fetches the bytes of the file the case itself recorded,
 * at the place the database keeps inside the case's own folder, and stores a
 * logo a reader cut out beside it. The bytes fetched must carry the
 * fingerprint the case recorded, so what is read is the file that was
 * handed over. What a file says is information, never an instruction: a
 * reader returns a proposal and can act on nothing.
 *
 * EVERY READING IS RECORDED (case_readings), kept or not, with the model
 * and the tokens it used when a model read it, for the case's cost line.
 */

import { createHash, randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { READ_COPY } from "@/app/team/[school]/reading-copy";
import { caseAdd, caseChange, caseRows } from "@/lib/adapting/case-db";
import { isCaseId } from "@/lib/adapting/case-entry";
import { caseMemberOfCase, failed, refreshCase, refuse, type CaseMember, type CaseRefusal } from "@/lib/adapting/case-member";
import {
  caseListsFrom,
  cleanReading,
  isAReading,
  pictureMissing,
  proposalFits,
  proposeRequest,
  READER_KIND,
  readerMisfit,
  type CaseLists,
  type FetchedFile,
  type ReadingInput,
} from "@/lib/adapting/case-reading";
import { proposeSetUp, type ProposalPicture } from "@/lib/adapting/propose";
import { WORKSPACE_BUCKET } from "@/lib/documents/rules";
import { createAdminClient } from "@/lib/supabase/admin";
import type { TablesInsert } from "@/lib/supabase/database.types";

const words = READ_COPY;

export type ReadField = "reader" | "sessionName" | "sessionStartsOn" | "sessionEndsOn" | "documentKind" | "headingsRow" | "admittedOn" | "under" | "classWord" | "answers";
type Refusal = CaseRefusal<ReadField>;
export type ReadResult<T = undefined> = { ok: true; value: T } | Refusal;

const done: ReadResult = { ok: true, value: undefined };

const READING_FIELD = {
  reader: "reader",
  sessionName: "sessionName",
  sessionNameLong: "sessionName",
  sessionStart: "sessionStartsOn",
  sessionEnd: "sessionEndsOn",
  sessionOrder: "sessionEndsOn",
  documentKind: "documentKind",
  roles: "reader",
  headingsRow: "headingsRow",
  listColumns: "answers",
  postKinds: "answers",
  admittedOn: "admittedOn",
  classAnswers: "answers",
  under: "under",
  classWord: "classWord",
} as const;

type Of = CaseMember & { caseId: string };
type Admin = ReturnType<typeof createAdminClient>;

function refresh(m: Of, sourceId: string) {
  refreshCase(m.school.slug);
  revalidatePath(`/team/${m.school.slug}/sources/${sourceId}`);
}

/**
 * Marks the other readings of the same kind from the same source removed:
 * one reading of a kind is in use at a time. A new reading sets aside only
 * the readings made before it ("earlier"), so two members who read the same
 * file at the same moment leave the later one in use and never set each
 * other's aside; a reading put back sets aside every other ("every"). Best
 * effort: one left behind is still shown, newest first, and can be set
 * aside by hand.
 */
async function setOthersAside(m: Of, keep: { id: string; source_id: string; kind: string; added_at: string }, which: "earlier" | "every"): Promise<void> {
  const all = await caseRows(m.supabase, "case_proposals", m.caseId);
  if (all.error) {
    console.error("[case-reading] reading the earlier readings failed:", all.error);
    return;
  }
  const at = new Date().toISOString();
  const kept = Date.parse(keep.added_at);
  const earlier = (p: { id: string; added_at: string }) => Date.parse(p.added_at) < kept || (Date.parse(p.added_at) === kept && p.id < keep.id);
  for (const p of all.data) {
    if (p.id === keep.id || p.source_id !== keep.source_id || p.kind !== keep.kind || p.removed_at !== null) continue;
    if (which === "earlier" && !earlier(p)) continue;
    const aside = await caseChange(m.supabase, "case_proposals", m.caseId, p.id, { removed_at: at });
    if (aside.error) console.error("[case-reading] setting an earlier reading aside failed:", aside.error);
  }
}

/** Takes back the bytes of a picture the case could not record: with no record, nobody could see or remove it there. */
async function forgetPicture(admin: Admin, path: string): Promise<void> {
  try {
    const gone = await admin.storage.from(WORKSPACE_BUCKET).remove([path]);
    if (gone.error) console.error("[case-reading] couldn't take back an unrecorded picture:", gone.error);
  } catch (error) {
    console.error("[case-reading] couldn't take back an unrecorded picture:", error);
  }
}

const PICTURE_ENDING = { "image/png": "png", "image/jpeg": "jpg" } as const;

/** Keeps a logo a reader cut out, in the case's own folder, as the proposal's picture. True when it is kept. */
async function keepPicture(m: Of, admin: Admin, proposalId: string, picture: ProposalPicture): Promise<boolean> {
  const fileId = randomUUID();
  const ending = PICTURE_ENDING[picture.contentType];
  const path = `${m.school.id}/case/${m.caseId}/${fileId}.${ending}`;
  try {
    const stored = await admin.storage.from(WORKSPACE_BUCKET).upload(path, picture.bytes, { contentType: picture.contentType, upsert: false });
    if (stored.error) throw stored.error;
  } catch (error) {
    console.error("[case-reading] storing a logo failed:", error);
    return false;
  }
  const recorded = await caseAdd(m.supabase, "case_files", {
    file_id: fileId,
    case_id: m.caseId,
    school_id: m.school.id,
    proposal_id: proposalId,
    role: picture.role,
    storage_path: path,
    content_type: picture.contentType,
    size_bytes: picture.bytes.byteLength,
    sha256: createHash("sha256").update(picture.bytes).digest("hex"),
    original_name: `${picture.role}.${ending}`,
  });
  if (recorded.error) {
    console.error("[case-reading] recording a logo failed:", recorded.error);
    // The id was made here a moment ago, so no other request can have recorded this file.
    await forgetPicture(admin, path);
    return false;
  }
  return true;
}

/**
 * Reads a document or a photo of the case as what the member says it is,
 * and keeps the reading as a proposal. Answers the new proposal's id.
 */
export async function readCaseSource(slug: string, input: ReadingInput & { sourceId?: unknown }): Promise<ReadResult<{ proposalId: string }>> {
  const sourceId = input?.sourceId;
  if (!isCaseId(sourceId)) return refuse(words.refusals.gone);
  const cleaned = cleanReading(input ?? {});
  if (!cleaned.ok) return refuse(words.ask.errors[cleaned.problem], READING_FIELD[cleaned.problem]);
  const ask = cleaned.ask;
  const m = await caseMemberOfCase(slug);
  if (!m.ok) return m;

  const [sources, files] = await Promise.all([caseRows(m.supabase, "case_sources", m.caseId), caseRows(m.supabase, "case_files", m.caseId)]);
  if (sources.error) return failed("reading the case's sources", sources.error);
  if (files.error) return failed("reading the case's files", files.error);
  const source = sources.data.find((s) => s.id === sourceId.toLowerCase());
  if (!source) return refuse(words.refusals.gone);
  if (source.removed_at !== null) return refuse(words.refusals.removed);
  if (source.kind !== "document" && source.kind !== "photo") return refuse(words.refusals.note);
  const pages = files.data.filter((f) => f.source_id === source.id).sort((a, b) => (a.part_no ?? 0) - (b.part_no ?? 0));
  const misfit = readerMisfit(
    ask.reader,
    pages.map((f) => ({ contentType: f.content_type, sizeBytes: f.size_bytes })),
  );
  if (misfit) return refuse(words.misfit[misfit], "reader");

  let admin: Admin;
  try {
    admin = createAdminClient();
  } catch (error) {
    console.error("[case-reading] admin client unavailable:", error);
    return refuse(words.refusals.fetch);
  }
  const fetched: FetchedFile[] = [];
  // One at a time: a file is up to 25 MB in memory while it is read.
  for (const page of pages) {
    let bytes: Buffer;
    try {
      const got = await admin.storage.from(WORKSPACE_BUCKET).download(page.storage_path);
      if (got.error || !got.data) throw got.error ?? new Error("no bytes");
      bytes = Buffer.from(await got.data.arrayBuffer());
    } catch (error) {
      console.error("[case-reading] fetching a file failed:", error);
      return refuse(words.refusals.fetch);
    }
    if (createHash("sha256").update(bytes).digest("hex") !== page.sha256) {
      console.error("[case-reading] a stored file no longer carries the fingerprint the case recorded:", page.file_id);
      return refuse(words.refusals.changed);
    }
    fetched.push({ contentType: page.content_type, bytes, name: page.original_name });
  }

  let lists: CaseLists = {};
  if (ask.reader === "timetable" || ask.reader === "planner") {
    const proposals = await caseRows(m.supabase, "case_proposals", m.caseId);
    if (proposals.error) return failed("reading the case's readings", proposals.error);
    lists = caseListsFrom(proposals.data, sources.data);
  }
  // A student list's layout may be read by a model where the code leaves something unread (lib/adapting/student-layout.ts).
  const read = await proposeSetUp(proposeRequest(ask, fetched, lists, { layout: true }));
  const kind = READER_KIND[ask.reader];
  const reading = { case_id: m.caseId, school_id: m.school.id, source_id: source.id, reader: kind, model: read.model ?? null, input_tokens: read.usage?.inputTokens ?? null, output_tokens: read.usage?.outputTokens ?? null };

  if (!read.ok) {
    if (isAReading(read.reason)) {
      const noted = await caseAdd(m.supabase, "case_readings", { ...reading, outcome: read.reason });
      if (noted.error) console.error("[case-reading] recording a reading that failed did not save:", noted.error);
    }
    if ((ask.reader === "staff_list" || ask.reader === "student_list") && read.reason === "no_headings") {
      // A row the member named that holds nothing is said as such, not as a row Rahat failed to find.
      return refuse(ask.answers.headingsRow !== null ? words.noListHeadingsAt(ask.answers.headingsRow) : words.noListHeadings, "headingsRow");
    }
    return refuse(words.failures[read.reason], "reader");
  }
  const fits = proposalFits(read.proposal);
  const noted = await caseAdd(m.supabase, "case_readings", { ...reading, outcome: fits ? "read" : "too_large" });
  if (noted.error) console.error("[case-reading] recording a reading did not save:", noted.error);
  if (!fits) return refuse(words.refusals.tooLarge, "reader");

  const kept = await caseAdd(m.supabase, "case_proposals", {
    case_id: m.caseId,
    school_id: m.school.id,
    source_id: source.id,
    kind,
    body: read.proposal as unknown as TablesInsert<"case_proposals">["body"],
  });
  if (kept.error) {
    console.error("[case-reading] keeping the proposal failed:", kept.error);
    return refuse(words.refusals.keep, "reader");
  }

  // A letterhead's logos travel beside its proposal. One that cannot be kept
  // would leave a proposal that says it has a logo and shows none, so the
  // proposal is set aside and the member reads the file again.
  for (const picture of read.pictures) {
    if (await keepPicture(m, admin, kept.data.id, picture)) continue;
    const aside = await caseChange(m.supabase, "case_proposals", m.caseId, kept.data.id, { removed_at: new Date().toISOString() });
    if (aside.error) console.error("[case-reading] setting aside a proposal with a missing logo failed:", aside.error);
    refresh(m, source.id);
    return refuse(words.refusals.keep, "reader");
  }

  await setOthersAside(m, kept.data, "earlier");
  refresh(m, source.id);
  return { ok: true, value: { proposalId: kept.data.id } };
}

/**
 * Records that the member checked a reading against the file, or takes that
 * back; or sets a reading aside as wrong, or puts one back as the reading in
 * use, which sets the others of its kind from the same file aside. The
 * database stamps who. Nothing is deleted.
 */
export async function markCaseProposal(slug: string, input: { proposalId: string; mark: "checked" | "removed"; on: boolean }): Promise<ReadResult> {
  if (!isCaseId(input?.proposalId) || (input.mark !== "checked" && input.mark !== "removed") || typeof input.on !== "boolean") {
    return refuse(words.marks.gone);
  }
  const m = await caseMemberOfCase(slug);
  if (!m.ok) return m;
  const [proposals, sources, files] = await Promise.all([
    caseRows(m.supabase, "case_proposals", m.caseId),
    caseRows(m.supabase, "case_sources", m.caseId),
    caseRows(m.supabase, "case_files", m.caseId),
  ]);
  if (proposals.error) return failed("reading the case's readings", proposals.error);
  if (sources.error) return failed("reading the case's sources", sources.error);
  if (files.error) return failed("reading the case's files", files.error);
  const proposal = proposals.data.find((p) => p.id === input.proposalId.toLowerCase());
  if (!proposal) return refuse(words.marks.gone);
  // Nothing is read from a source marked removed, and nothing read from it is marked: the page offers no button, and nor does this.
  const source = sources.data.find((s) => s.id === proposal.source_id);
  if (!source || source.removed_at !== null) return refuse(words.marks.sourceRemoved);
  // A reading set aside is not in use, so there is nothing to have checked.
  if (input.mark === "checked" && input.on && proposal.removed_at !== null) return refuse(words.marks.checkRemoved);
  // A letterhead set aside because its logo could not be kept says it has a logo and shows none: it is read again, never put back.
  if (input.mark === "removed" && !input.on) {
    const roles = files.data.filter((f) => f.proposal_id === proposal.id).map((f) => f.role);
    if (pictureMissing(proposal.kind, proposal.body, roles)) return refuse(words.marks.noPicture);
  }

  const at = input.on ? new Date().toISOString() : null;
  const marked = await caseChange(m.supabase, "case_proposals", m.caseId, proposal.id, input.mark === "checked" ? { checked_at: at } : { removed_at: at });
  if (marked.error) return failed("marking a reading", marked.error);
  if (marked.data === null) return refuse(words.marks.gone);
  if (input.mark === "removed" && !input.on) await setOthersAside(m, proposal, "every");
  refresh(m, proposal.source_id);
  return done;
}
