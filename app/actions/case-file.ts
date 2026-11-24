"use server";

/**
 * A school's case file, written from the Rahat team's screens
 * (docs/adapting-plan.md, section 5.1; pull request A2): opening the case,
 * the people the owner chose, a note of what was said on a visit, and the
 * documents and photos the school handed over.
 *
 * WHO. Every action reads the signed-in person again and asks the database
 * whether they are on the Rahat team (is_rahat_team()), then finds the school
 * through team_schools(), which answers nothing for anyone else. Anyone not
 * on the team is told the page doesn't exist, the words the page itself gives
 * them, so nobody at a school learns a case file is there (the owner's
 * decisions 8 and 18). The team's own functions refuse them again.
 *
 * HOW. Nobody holds a right on a case table, so every read and write goes
 * through the team's functions as the signed-in member (lib/adapting/
 * case-db.ts). Who added a row, and who made each mark, is stamped by the
 * database, so an action passes only the "at". Nothing is deleted: a person
 * or a source is marked removed and can be put back. A source's words never
 * change.
 *
 * FILES go straight from the browser to the private workspace-files bucket,
 * under <school>/case/<case>/, through a one-time link made with the secret
 * key once the member is checked (a server action's body holds 3 MB, a
 * handbook far more). Once a file has arrived the server fetches it, checks
 * it is the kind its name says and measures it; the member's own sign-in
 * then adds the source and the file's record (its place, size, fingerprint
 * and name) to the case, which the database refuses for a place outside the
 * case's own folder. The record is the case's own, never a row of the
 * school's list of files. The secret key touches storage alone; it is given
 * nothing on the case.
 */

import { createHash, randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { CASE_COPY, caseSchool } from "@/app/team/[school]/case-view";
import {
  caseBytesAreType,
  caseFilePath,
  caseSourceKind,
  cleanNote,
  cleanPerson,
  cleanRemovedWhy,
  cleanSourceTitle,
  isCaseId,
  receivedAt,
  type NoteInput,
  type PersonInput,
} from "@/lib/adapting/case-entry";
import { caseAdd, caseChange, caseRows } from "@/lib/adapting/case-db";
import { todayInIndia } from "@/lib/attendance/register";
import { UPLOAD_MAX_BYTES, WORKSPACE_BUCKET, cleanFileName, isUploadType, titleFromFileName, uploadProblem, type UploadType } from "@/lib/documents/rules";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const words = CASE_COPY;

export type CaseField = "name" | "role" | "plural" | "email" | "words" | "heading" | "from" | "day" | "title" | "why";
type Refusal = { ok: false; error: string; field?: CaseField };
export type CaseResult<T = undefined> = { ok: true; value: T } | Refusal;

const done: CaseResult = { ok: true, value: undefined };
const refuse = (error: string, field?: CaseField): Refusal => (field ? { ok: false, error, field } : { ok: false, error });

function failed(where: string, error: unknown): Refusal {
  console.error(`[case-file] ${where} failed:`, error);
  return refuse(words.refusals.tryAgain);
}

type Member = {
  supabase: Awaited<ReturnType<typeof createClient>>;
  school: { id: string; slug: string; caseId: string | null };
};

/** The signed-in member of the Rahat team, and the school the page is for. */
async function member(slug: unknown): Promise<({ ok: true } & Member) | Refusal> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return refuse(words.refusals.signIn);
  const onTeam = await supabase.rpc("is_rahat_team");
  if (onTeam.error) return failed("asking who is on the team", onTeam.error);
  if (onTeam.data !== true) return refuse(words.refusals.notFound);
  const schools = await supabase.rpc("team_schools");
  if (schools.error) return failed("reading the schools", schools.error);
  const school = caseSchool(schools.data ?? [], typeof slug === "string" ? slug : "");
  if (!school) return refuse(words.refusals.notFound);
  return { ok: true, supabase, school: { id: school.id, slug: school.slug, caseId: school.caseId } };
}

/** The same, for a school whose case file is open. */
async function memberOfCase(slug: unknown): Promise<({ ok: true; caseId: string } & Member) | Refusal> {
  const m = await member(slug);
  if (!m.ok) return m;
  if (!m.school.caseId) return refuse(words.refusals.noCase);
  return { ...m, caseId: m.school.caseId };
}

function refresh(slug: string) {
  revalidatePath("/team");
  revalidatePath(`/team/${slug}`);
}

/** Opens a school's case file. Opening one that is already open changes nothing. */
export async function openCase(slug: string): Promise<CaseResult> {
  const m = await member(slug);
  if (!m.ok) return m;
  if (!m.school.caseId) {
    const made = await caseAdd(m.supabase, "onboarding_cases", { school_id: m.school.id });
    // Someone on the team opened it a moment ago: it is open, which is what was asked.
    if (made.error && made.error.code !== "23505") return failed("opening the case", made.error);
  }
  refresh(m.school.slug);
  return done;
}

// ─── the people chosen ───────────────────────────────────────────────────────

const PERSON_FIELD = { name: "name", nameLong: "name", role: "role", roleLong: "role", pluralLong: "plural", email: "email" } as const;

/** Adds a chosen person, or changes one already on the list when `personId` names them. */
export async function saveCasePerson(slug: string, input: PersonInput & { personId?: string }): Promise<CaseResult> {
  const cleaned = cleanPerson(input ?? {});
  if (!cleaned.ok) return refuse(words.people.errors[cleaned.problem], PERSON_FIELD[cleaned.problem]);
  const personId = input?.personId;
  if (personId !== undefined && !isCaseId(personId)) return refuse(words.people.errors.gone);
  const m = await memberOfCase(slug);
  if (!m.ok) return m;

  if (personId === undefined) {
    const added = await caseAdd(m.supabase, "case_people", { case_id: m.caseId, school_id: m.school.id, ...cleaned.person });
    if (added.error) return personRefusal("adding a person", added.error);
  } else {
    const changed = await caseChange(m.supabase, "case_people", m.caseId, personId.toLowerCase(), cleaned.person);
    if (changed.error) return personRefusal("changing a person", changed.error);
    if (changed.data === null) return refuse(words.people.errors.gone);
  }
  refresh(m.school.slug);
  return done;
}

/** One address belongs to one person on a case's list (case_people_email_uq). */
function personRefusal(where: string, error: { code?: string }): Refusal {
  if (error.code === "23505") return refuse(words.people.errors.emailTaken, "email");
  return failed(where, error);
}

/**
 * Records that a chosen person said stop (no more emailed questions) or may
 * be asked again, or takes them off the list or puts them back. The database
 * stamps who.
 */
export async function markCasePerson(slug: string, input: { personId: string; mark: "stopped" | "removed"; on: boolean }): Promise<CaseResult> {
  if (!isCaseId(input?.personId) || (input.mark !== "stopped" && input.mark !== "removed") || typeof input.on !== "boolean") {
    return refuse(words.people.errors.gone);
  }
  const m = await memberOfCase(slug);
  if (!m.ok) return m;
  const at = input.on ? new Date().toISOString() : null;
  const marked = await caseChange(
    m.supabase,
    "case_people",
    m.caseId,
    input.personId.toLowerCase(),
    input.mark === "stopped" ? { stopped_at: at } : { removed_at: at },
  );
  // Put back while someone else on the list now has their address.
  if (marked.error) return personRefusal("marking a person", marked.error);
  if (marked.data === null) return refuse(words.people.errors.gone);
  refresh(m.school.slug);
  return done;
}

/** Whether a person is on this case's list today: a note or a document names only someone who is. */
async function onTheList(m: Member & { caseId: string }, personId: string): Promise<"yes" | "no" | Refusal> {
  const people = await caseRows(m.supabase, "case_people", m.caseId);
  if (people.error) return failed("finding the person", people.error);
  return people.data.some((p) => p.id === personId && p.removed_at === null) ? "yes" : "no";
}

// ─── notes ───────────────────────────────────────────────────────────────────

const NOTE_FIELD = { words: "words", wordsLong: "words", headingLong: "heading", from: "from", day: "day" } as const;

/** Adds a note of what the member learned: their own observation, or what someone told them. */
export async function addCaseNote(slug: string, input: NoteInput): Promise<CaseResult> {
  const cleaned = cleanNote(input ?? {}, todayInIndia());
  if (!cleaned.ok) return refuse(words.note.errors[cleaned.problem], NOTE_FIELD[cleaned.problem]);
  const m = await memberOfCase(slug);
  if (!m.ok) return m;
  if (cleaned.note.person_id !== null) {
    const listed = await onTheList(m, cleaned.note.person_id);
    if (typeof listed !== "string") return listed;
    if (listed === "no") return refuse(words.note.errors.person, "from");
  }
  const added = await caseAdd(m.supabase, "case_sources", { case_id: m.caseId, school_id: m.school.id, ...cleaned.note });
  if (added.error) return failed("adding a note", added.error);
  refresh(m.school.slug);
  return done;
}

// ─── documents and photos ────────────────────────────────────────────────────

export type CaseUploadLink = { fileId: string; path: string; token: string };

/** Who gave the files and the day they were received, as the form sends them: the person's id (null for nobody in particular) and the moment. */
function uploadFromAndDay(input: { from?: unknown; day?: unknown }): { ok: true; personId: string | null; at: string } | Refusal {
  const from = input?.from === "" || input?.from === undefined ? null : input.from;
  if (from !== null && !isCaseId(from)) return refuse(words.upload.errors.person, "from");
  const at = receivedAt(input?.day, todayInIndia());
  if (at === null) return refuse(words.upload.errors.day, "day");
  return { ok: true, personId: from === null ? null : from.toLowerCase(), at };
}

/** A refusal when the person named as giving the files is not on the case's list; null when they are, or nobody was named. */
async function giverRefusal(m: Member & { caseId: string }, personId: string | null): Promise<Refusal | null> {
  if (personId === null) return null;
  const listed = await onTheList(m, personId);
  if (typeof listed !== "string") return listed;
  return listed === "no" ? refuse(words.upload.errors.person, "from") : null;
}

/**
 * One-time links to send files straight into the case's own folder. Who gave
 * them and the day are checked here too, before a byte is sent: a batch
 * refused for its day only after 250 MB had travelled would have to travel
 * again.
 */
export async function caseUploadLinks(slug: string, input: { files: { type: string; size: number }[]; from: string; day: string }): Promise<CaseResult<CaseUploadLink[]>> {
  const files = (Array.isArray(input?.files) ? input.files : []).map((f) => ({ type: String(f?.type ?? ""), size: Number(f?.size ?? 0) }));
  const problem = uploadProblem(files);
  if (problem) return refuse(words.upload.errors[problem]);
  const checked = uploadFromAndDay(input);
  if (!checked.ok) return checked;
  const m = await memberOfCase(slug);
  if (!m.ok) return m;
  const notListed = await giverRefusal(m, checked.personId);
  if (notListed) return notListed;
  try {
    const storage = createAdminClient().storage.from(WORKSPACE_BUCKET);
    const links = await Promise.all(
      files.map(async (f) => {
        const fileId = randomUUID();
        const path = caseFilePath(m.school.id, m.caseId, fileId, f.type as UploadType);
        const signed = await storage.createSignedUploadUrl(path);
        if (signed.error || !signed.data) throw signed.error ?? new Error("no upload link");
        return { fileId, path, token: signed.data.token };
      }),
    );
    return { ok: true, value: links };
  } catch (error) {
    console.error("[case-file] couldn't make upload links:", error);
    return refuse(words.upload.errors.start);
  }
}

export type CaseUploadsRecorded = { added: string[]; failed: { fileId: string; error: string }[] };

/**
 * Keeps the files that arrived: each becomes a source of the case (a picture
 * a photo, anything else a document) with its one file, dated the day it was
 * received and naming who gave it when someone did. A file that did not
 * arrive, or is not the kind its name says, is answered in `failed` and the
 * rest are kept. Asking twice for the same file keeps it once.
 */
export async function recordCaseUploads(
  slug: string,
  input: { files: { fileId: string; type: string; name: string }[]; from: string; day: string },
): Promise<CaseResult<CaseUploadsRecorded>> {
  const files = Array.isArray(input?.files) ? input.files : [];
  if (files.length === 0) return refuse(words.upload.errors.none);
  if (uploadProblem(files.map((f) => ({ type: String(f?.type ?? ""), size: 1 }))) === "too_many") return refuse(words.upload.errors.too_many);
  if (files.some((f) => !isCaseId(f?.fileId) || !isUploadType(f?.type))) return refuse(words.upload.errors.arrived);
  const checked = uploadFromAndDay(input);
  if (!checked.ok) return checked;
  const { personId, at } = checked;
  const m = await memberOfCase(slug);
  if (!m.ok) return m;
  const notListed = await giverRefusal(m, personId);
  if (notListed) return notListed;

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch (error) {
    console.error("[case-file] admin client unavailable:", error);
    return refuse(words.refusals.unavailable);
  }

  // Asked twice (a second press, a retry after a dropped answer): what is already in the case is kept once.
  const inCase = await caseRows(m.supabase, "case_files", m.caseId);
  if (inCase.error) return failed("reading the case's files", inCase.error);
  const already = new Set(inCase.data.map((f) => f.file_id));

  const added: string[] = [];
  const failures: { fileId: string; error: string }[] = [];
  const asked = new Set<string>();
  // One at a time: each file is up to 25 MB in memory while it is checked and fingerprinted.
  for (const f of files) {
    const fileId = f.fileId.toLowerCase();
    // Named twice in one go, it is still one file.
    if (asked.has(fileId)) continue;
    asked.add(fileId);
    const type = f.type as UploadType;
    const kept = already.has(fileId) ? null : await keepFile(m, admin, { fileId, type, name: cleanFileName(f.name), personId, at });
    if (kept === null) added.push(fileId);
    else failures.push({ fileId, error: kept });
  }
  if (added.length > 0) refresh(m.school.slug);
  return { ok: true, value: { added, failed: failures } };
}

/**
 * Takes a refused file's bytes back out of the case's folder: the case keeps
 * no record of it, so nobody could ever see or remove it there. Only for a
 * file refused for what it is (empty, too big, not the kind its name says),
 * which no other request could have recorded; a file whose record failed
 * stays, because a second press may have recorded the same file. A removal
 * that fails is only logged: it leaves the bytes where they would have been
 * anyway.
 */
async function forgetRefusedFile(admin: ReturnType<typeof createAdminClient>, path: string): Promise<void> {
  try {
    const gone = await admin.storage.from(WORKSPACE_BUCKET).remove([path]);
    if (gone.error) console.error("[case-file] couldn't take back a refused file:", gone.error);
  } catch (error) {
    console.error("[case-file] couldn't take back a refused file:", error);
  }
}

/** Keeps one arrived file in the case. Null when it is kept; otherwise why not, in the screen's words. */
async function keepFile(
  m: Member & { caseId: string },
  admin: ReturnType<typeof createAdminClient>,
  file: { fileId: string; type: UploadType; name: string; personId: string | null; at: string },
): Promise<string | null> {
  const e = words.upload.errors;
  const path = caseFilePath(m.school.id, m.caseId, file.fileId, file.type);
  let bytes: Buffer;
  try {
    const got = await admin.storage.from(WORKSPACE_BUCKET).download(path);
    if (got.error || !got.data) return e.arrived;
    bytes = Buffer.from(await got.data.arrayBuffer());
  } catch (error) {
    console.error("[case-file] fetching the file failed:", error);
    return e.arrived;
  }
  const refusal = bytes.byteLength === 0 ? e.empty : bytes.byteLength > UPLOAD_MAX_BYTES ? e.size : !caseBytesAreType(bytes, file.type) ? e.notThatKind : null;
  if (refusal !== null) {
    await forgetRefusedFile(admin, path);
    return refusal;
  }

  const source = await caseAdd(m.supabase, "case_sources", {
    case_id: m.caseId,
    school_id: m.school.id,
    kind: caseSourceKind(file.type),
    via: "document",
    person_id: file.personId,
    title: titleFromFileName(file.name),
    received_at: file.at,
  });
  if (source.error) {
    console.error("[case-file] adding the source failed:", source.error);
    return e.keep;
  }
  const recorded = await caseAdd(m.supabase, "case_files", {
    file_id: file.fileId,
    case_id: m.caseId,
    school_id: m.school.id,
    source_id: source.data.id,
    part_no: 1,
    storage_path: path,
    content_type: file.type,
    size_bytes: bytes.byteLength,
    sha256: createHash("sha256").update(bytes).digest("hex"),
    original_name: file.name,
  });
  if (recorded.error) {
    console.error("[case-file] recording the file failed:", recorded.error);
    // A document with no file says nothing: it is marked removed, so a second try starts clean.
    const undone = await caseChange(m.supabase, "case_sources", m.caseId, source.data.id, {
      removed_at: new Date().toISOString(),
      removed_why: "Its file could not be kept.",
    });
    if (undone.error) console.error("[case-file] marking the empty source removed failed:", undone.error);
    return e.keep;
  }
  return null;
}

// ─── a source's title, and removing one ──────────────────────────────────────

/** Gives a note or a document a title that says what it is ("Staff handbook 2026", not "IMG_2041"). */
export async function renameCaseSource(slug: string, input: { sourceId: string; title: string }): Promise<CaseResult> {
  if (!isCaseId(input?.sourceId)) return refuse(words.sources.errors.gone);
  const title = cleanSourceTitle(input.title);
  if (title === null) return refuse(words.sources.errors.title, "title");
  const m = await memberOfCase(slug);
  if (!m.ok) return m;
  const renamed = await caseChange(m.supabase, "case_sources", m.caseId, input.sourceId.toLowerCase(), { title });
  if (renamed.error) return failed("renaming a source", renamed.error);
  if (renamed.data === null) return refuse(words.sources.errors.gone);
  refresh(m.school.slug);
  return done;
}

/**
 * Marks a note or a document removed (added by mistake: another school's
 * file, a wrong person), with why when the member says, or puts it back. It
 * is kept either way; the database opens again any question it had answered.
 */
export async function markCaseSourceRemoved(slug: string, input: { sourceId: string; removed: boolean; why?: string }): Promise<CaseResult> {
  if (!isCaseId(input?.sourceId) || typeof input.removed !== "boolean") return refuse(words.sources.errors.gone);
  const why = input.removed ? cleanRemovedWhy(input.why) : null;
  if (why === "long") return refuse(words.sources.errors.whyLong, "why");
  const m = await memberOfCase(slug);
  if (!m.ok) return m;
  const marked = await caseChange(m.supabase, "case_sources", m.caseId, input.sourceId.toLowerCase(), {
    removed_at: input.removed ? new Date().toISOString() : null,
    removed_why: why,
  });
  if (marked.error) return failed("marking a source", marked.error);
  if (marked.data === null) return refuse(words.sources.errors.gone);
  refresh(m.school.slug);
  return done;
}
