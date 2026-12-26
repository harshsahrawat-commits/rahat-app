"use server";

/**
 * "Show Rahat your card" (the documents' core, pull request 8; the owner's
 * answer to Q2 of 1 November 2026): the admin uploads the school's own report
 * card on a stage's page, and Rahat rebuilds it as a draft layout for the
 * admin to check.
 *
 *  - exampleUploadLink: a one-time link to upload the card straight to the
 *    private workspace-files bucket, at <school>/examples/<file>.<ending>,
 *    made with the secret key only after the admin is checked, so the file
 *    never passes through Rahat's server on its way in (as the year planner
 *    and the Workspace's uploads do).
 *  - readSchoolCard: once the file has arrived, the server fetches it, checks
 *    it is the kind it claims and records it (record_server_file(), the
 *    service role only, with the fingerprint computed here), then Rahat reads
 *    it (lib/documents/example-reader.ts, one model call) and the reading is
 *    made Rahat's JSON (lib/documents/example-layout.ts), checked against the
 *    editor's schema and Rahat's records like any page the admin saves, and
 *    saved as a new draft through save_layout_draft() as the admin, naming
 *    the example and what could not be placed. The database refuses anyone
 *    but the school's admin. A draft already open stays in Versions.
 *  - readSchoolDocument ("Show Rahat your document", after pull request 9):
 *    the same upload and reading for any other document the school uses,
 *    which the admin says is a certificate, a letter, a circular, a form or
 *    something else, and names. Rahat reads it with the document's own
 *    instructions into a new draft of that kind and name; a document of the
 *    same kind and name already in use is what the draft changes.
 *  - readSchoolLetterhead ("Read paper", part 2 of the pull
 *    request): the same upload, of a picture of a page that carries the
 *    school's letterhead, read for the letterhead's words, layout and font,
 *    with each logo cut out of it and stored like an uploaded logo. The look
 *    form is filled with the answer and nothing is kept until Save.
 *
 * The file is kept whatever the reading gives, as every example is (nothing
 * in the examples folder is erased). A ledger line records the draft with
 * how many records were placed and the tokens the reading used.
 */

import { createHash, randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { gateAdmin } from "@/app/[school]/admin/action-gate";
import { ADMIN_COPY } from "@/app/[school]/admin/copy";
import { documentsCopy } from "@/app/[school]/admin/documents/copy";
import { checkDocumentBody, documentText } from "@/lib/documents/editor/schema";
import { documentHtml } from "@/lib/documents/editor/print-html";
import {
  bytesAreType,
  EXAMPLE_MAX_BYTES,
  EXAMPLE_TYPES,
  exampleProblem,
  examplePath,
  isExampleType,
  isLetterheadPictureType,
  WORD_TYPE,
  type ExampleType,
} from "@/lib/documents/example";
import { layoutFromReading } from "@/lib/documents/example-layout";
import { readExampleCard, readExampleDocument, type ExampleInput } from "@/lib/documents/example-reader";
import { unknownFields } from "@/lib/documents/fields";
import type { DocumentFont } from "@/lib/documents/fonts";
import { HPC_STAGE_INFO, isHpcStage } from "@/lib/documents/hpc";
import { readReportCardLayouts, REPORT_CARD_KIND } from "@/lib/documents/layouts";
import { cutLogo } from "@/lib/documents/letterhead-cut";
import { letterheadPicture, letterheadWords, readLetterhead, type LetterheadPicture, type LogoBoxReading } from "@/lib/documents/letterhead-reader";
import { prepareLogo } from "@/lib/documents/logo";
import { storeLogo } from "@/lib/documents/logo-store";
import type { LetterheadPreset } from "@/lib/documents/look";
import { readWord } from "@/lib/documents/reading/word";
import { documentName, isSchoolDocumentKind } from "@/lib/documents/school-documents";
import { arrivingPath, cleanFileName, WORKSPACE_BUCKET } from "@/lib/documents/rules";
import { recordEvent } from "@/lib/events";
import { createRateLimiter } from "@/lib/rate-limit";
import type { AdminActor } from "@/lib/school/admin-action";
import type { SetupResult } from "@/lib/school/setup-result";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/database.types";
import { arrivedFile } from "@/lib/documents/arrived-file";

const words = documentsCopy().cards.example;

type Refusal = Extract<SetupResult, { ok: false }>;
export type ExampleLinkResult = { ok: true; fileId: string; path: string; token: string } | Refusal;
export type SchoolCardResult = { ok: true; layoutId: string; placed: number; unplaced: number } | Refusal;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Six readings in ten minutes for each admin: each one is a paid model call. */
const readings = createRateLimiter({ windowMs: 10 * 60_000, max: 6 });

function failed(where: string, error: unknown): Refusal {
  console.error(`[setup-examples] ${where} failed:`, error);
  return { ok: false, error: ADMIN_COPY.refusals.tryAgain };
}

/** The admin, signed in, of the school this page belongs to, with their sign-in's id. */
async function admin(slug: string): Promise<{ ok: true; actor: AdminActor; userId: string } | Refusal> {
  const gate = await gateAdmin(slug);
  if (!gate.ok) return { ok: false, error: gate.error };
  const {
    data: { user },
  } = await gate.actor.supabase.auth.getUser();
  if (!user) return { ok: false, error: ADMIN_COPY.refusals.signIn };
  return { ok: true, actor: gate.actor, userId: user.id };
}

/** A one-time link to upload the school's card straight to storage. */
export async function exampleUploadLink(slug: string, input: { type: string; size: number }): Promise<ExampleLinkResult> {
  const file = { type: String(input?.type ?? ""), size: Number(input?.size ?? 0) };
  const problem = exampleProblem(file);
  if (problem) return { ok: false, error: words.errors[problem] };
  const a = await admin(slug);
  if (!a.ok) return a;
  const fileId = randomUUID();
  const path = examplePath(a.actor.schoolId, fileId, file.type as ExampleType);
  try {
    const signed = await createAdminClient().storage.from(WORKSPACE_BUCKET).createSignedUploadUrl(arrivingPath(path));
    if (signed.error || !signed.data) throw signed.error ?? new Error("no upload link");
    return { ok: true, fileId, path: arrivingPath(path), token: signed.data.token };
  } catch (error) {
    console.error("[setup-examples] couldn't make the upload link:", error);
    return { ok: false, error: words.errors.uploadStart };
  }
}

/** The refusals an arrival may give, in the words of the screen that asked. */
type ArrivalErrors = { gone: string; size: string; notThatKind: string };

/**
 * The example that arrived through this admin's link, fetched with the secret
 * key, checked to be the kind it claims and recorded with its fingerprint.
 * Recorded once: a second try with the same file (after a reading that
 * failed) meets its own record, which is how it is known. The path names this
 * school and a file id only this admin's link was given, and that link cannot
 * replace the bytes.
 */
async function arrived(
  actor: AdminActor,
  userId: string,
  file: { fileId: string; type: ExampleType; name: unknown; fallback: string; errors: ArrivalErrors },
): Promise<{ ok: true; bytes: Buffer } | Refusal> {
  const path = examplePath(actor.schoolId, file.fileId, file.type);
  const got = await arrivedFile(path, file.type, { maxBytes: EXAMPLE_MAX_BYTES, anyFile: true });
  if (!got.ok) return { ok: false, error: file.errors[got.why === "failed" ? "gone" : got.why === "size" ? "size" : "notThatKind"] };
  const bytes = Buffer.from(got.bytes);
  if (bytes.byteLength === 0) return { ok: false, error: file.errors.size };
  if (!bytesAreType(bytes, file.type)) return { ok: false, error: file.errors.notThatKind };
  let storage: ReturnType<typeof createAdminClient>;
  try {
    storage = createAdminClient();
  } catch (error) {
    return failed("recording the example", error);
  }
  const recorded = await storage.rpc("record_server_file", {
    p_school_id: actor.schoolId,
    p_file_id: file.fileId,
    p_storage_path: path,
    p_content_type: file.type,
    p_size_bytes: bytes.byteLength,
    p_sha256: createHash("sha256").update(bytes).digest("hex"),
    p_original_name: cleanFileName(String(file.name ?? "")) || `${file.fallback}.${EXAMPLE_TYPES[file.type]}`,
    p_uploaded_by: userId,
  });
  if (recorded.error && recorded.error.code !== "23505") return failed("recording the example", recorded.error);
  return { ok: true, bytes };
}

/** What the model is given for each kind of file; null when a Word file cannot be read. */
async function inputFor(type: ExampleType, bytes: Buffer): Promise<ExampleInput | null> {
  if (type === "application/pdf") return { kind: "pdf", data: bytes };
  if (type === WORD_TYPE) {
    const word = await readWord(new Uint8Array(bytes));
    if (!word.ok) return null;
    // The words and tables only: a picture inside the file would be thousands of letters of no use here.
    const html = documentHtml(word.body).replace(/<img\b[^>]*>/g, "[picture]");
    return html.trim() && documentText(word.body).trim() ? { kind: "html", html } : null;
  }
  return { kind: "image", data: bytes };
}

/**
 * Records the card that arrived and has Rahat read it into a new draft of the
 * stage's report card. Answers the draft, how many records were placed and
 * how many places are left for the admin.
 */
export async function readSchoolCard(slug: string, input: { stage: string; fileId: string; type: string; name: string }): Promise<SchoolCardResult> {
  const stage = input?.stage;
  if (!isHpcStage(stage)) return { ok: false, error: documentsCopy().cards.errors.gone };
  if (!UUID.test(String(input?.fileId ?? ""))) return { ok: false, error: words.errors.gone };
  if (!isExampleType(input?.type)) return { ok: false, error: words.errors.type };
  const fileId = input.fileId.toLowerCase();
  const type = input.type;
  const a = await admin(slug);
  if (!a.ok) return a;
  const { actor, userId } = a;

  const got = await arrived(actor, userId, { fileId, type, name: input.name, fallback: "card", errors: words.errors });
  if (!got.ok) return got;
  const bytes = got.bytes;

  const card = await inputFor(type, bytes).catch(() => null);
  if (!card) return { ok: false, error: words.errors.unreadable };

  if (!readings.check(actor.staffId).ok) return { ok: false, error: words.errors.tooMany };
  const read = await readExampleCard(card);
  if (!read.ok) {
    readings.forget(actor.staffId);
    return { ok: false, error: read.reason === "no_key" ? words.errors.readUnavailable : words.errors.readFailed };
  }
  if (!read.reading.is_card) return { ok: false, error: words.errors.notACard };

  const made = layoutFromReading(read.reading);
  const checked = checkDocumentBody(made.body);
  if (!checked.ok || unknownFields(checked.body).length > 0) {
    return failed("checking the rebuilt card", checked.ok ? "unknown records" : checked.problem);
  }

  let active: string | null;
  try {
    const stages = await readReportCardLayouts(actor.supabase, actor.schoolId);
    active = stages.find((s) => s.stage === stage)?.active?.id ?? null;
  } catch (error) {
    return failed("reading the layouts", error);
  }
  const saved = await actor.supabase.rpc("save_layout_draft", {
    p_school_id: actor.schoolId,
    p_kind: REPORT_CARD_KIND,
    p_name: HPC_STAGE_INFO[stage].name,
    p_body: checked.body as Json,
    p_source: "example",
    p_example_file_id: fileId,
    p_unplaced: made.unplaced as unknown as Json,
    // The generated types take no null here; the function's default is null.
    p_replaces: active ?? undefined,
  });
  if (saved.error) {
    if (saved.error.hint === "documents_not_admin") return { ok: false, error: ADMIN_COPY.refusals.notAdmin };
    return failed("save_layout_draft", saved.error);
  }
  const layoutId = saved.data as string;
  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "document_layout",
    entityId: layoutId,
    action: "document_layout.drafted",
    payload: {
      stage,
      from: "example",
      file: fileId,
      placed: made.placed,
      unplaced: made.unplaced.length,
      model: read.model,
      input_tokens: read.usage.inputTokens,
      output_tokens: read.usage.outputTokens,
    },
  });
  revalidatePath(`/${actor.slug}/admin`, "layout");
  return { ok: true, layoutId, placed: made.placed, unplaced: made.unplaced.length };
}

const documentWords = documentsCopy().schoolDocuments.show;

/**
 * Records one of the school's other documents that arrived and has Rahat
 * read it, as the kind the admin said, into a new draft under the name the
 * admin gave. Answers the draft, how many records were placed and how many
 * places are left for the admin. The same readings limit as the cards: each
 * is a paid model call.
 */
export async function readSchoolDocument(
  slug: string,
  input: { kind: string; name: string; fileId: string; type: string; fileName: string },
): Promise<SchoolCardResult> {
  const errors = documentWords.errors;
  if (!isSchoolDocumentKind(input?.kind)) return { ok: false, error: errors.kind };
  const name = documentName(input?.name);
  if (!name) return { ok: false, error: errors.name };
  if (!UUID.test(String(input?.fileId ?? ""))) return { ok: false, error: errors.gone };
  if (!isExampleType(input?.type)) return { ok: false, error: errors.type };
  const kind = input.kind;
  const fileId = input.fileId.toLowerCase();
  const type = input.type;
  const a = await admin(slug);
  if (!a.ok) return a;
  const { actor, userId } = a;

  const got = await arrived(actor, userId, { fileId, type, name: input.fileName, fallback: "document", errors });
  if (!got.ok) return got;

  const page = await inputFor(type, got.bytes).catch(() => null);
  if (!page) return { ok: false, error: errors.unreadable };

  if (!readings.check(actor.staffId).ok) return { ok: false, error: errors.tooMany };
  const read = await readExampleDocument(page, kind);
  if (!read.ok) {
    readings.forget(actor.staffId);
    return { ok: false, error: read.reason === "no_key" ? errors.readUnavailable : errors.readFailed };
  }
  if (!read.reading.is_document) return { ok: false, error: errors.notACard };

  const made = layoutFromReading(read.reading);
  const checked = checkDocumentBody(made.body);
  if (!checked.ok || unknownFields(checked.body).length > 0) {
    return failed("checking the rebuilt document", checked.ok ? "unknown records" : checked.problem);
  }

  // The version of this kind and name in use, which the new draft changes.
  const inUse = await actor.supabase
    .from("document_layouts")
    .select("id")
    .eq("school_id", actor.schoolId)
    .eq("kind", kind)
    .eq("name", name)
    .eq("status", "active")
    .maybeSingle();
  if (inUse.error) return failed("reading the document in use", inUse.error);
  const saved = await actor.supabase.rpc("save_layout_draft", {
    p_school_id: actor.schoolId,
    p_kind: kind,
    p_name: name,
    p_body: checked.body as Json,
    p_source: "example",
    p_example_file_id: fileId,
    p_unplaced: made.unplaced as unknown as Json,
    // The generated types take no null here; the function's default is null.
    p_replaces: inUse.data?.id ?? undefined,
  });
  if (saved.error) {
    if (saved.error.hint === "documents_not_admin") return { ok: false, error: ADMIN_COPY.refusals.notAdmin };
    return failed("save_layout_draft", saved.error);
  }
  const layoutId = saved.data as string;
  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "document_layout",
    entityId: layoutId,
    action: "document_layout.drafted",
    payload: {
      kind,
      name,
      from: "example",
      file: fileId,
      placed: made.placed,
      unplaced: made.unplaced.length,
      model: read.model,
      input_tokens: read.usage.inputTokens,
      output_tokens: read.usage.outputTokens,
    },
  });
  revalidatePath(`/${actor.slug}/admin`, "layout");
  return { ok: true, layoutId, placed: made.placed, unplaced: made.unplaced.length };
}

const letterheadWordsCopy = documentsCopy().letterhead.read;

/** A logo Rahat cut from the paper, made ready and stored, for the form to show and Save to keep. */
export type ReadLogo = { fileId: string; src: string } | null;

export type SchoolLetterheadResult =
  | { ok: true; preset: LetterheadPreset; name: string; lines: string[]; font: DocumentFont; logo: ReadLogo; boardLogo: ReadLogo }
  | Refusal;

/**
 * Reads the letterhead from a page of the school's own paper ("Read it from
 * your paper", the documents' core, pull request 8, part 2), once the picture
 * has arrived through exampleUploadLink: a photo, or a PDF's first page the
 * browser drew. Rahat reads it (lib/documents/letterhead-reader.ts, one model
 * call) and cuts each logo out of the same picture (letterhead-cut.ts), made
 * ready and stored like an uploaded logo. Answers what the look form fills
 * in; nothing is kept in the letterhead until the admin presses Save, which
 * checks everything again (setup-documents.ts).
 */
export async function readSchoolLetterhead(slug: string, input: { fileId: string; type: string; name: string }): Promise<SchoolLetterheadResult> {
  const errors = letterheadWordsCopy.errors;
  if (!UUID.test(String(input?.fileId ?? ""))) return { ok: false, error: errors.gone };
  if (!isLetterheadPictureType(input?.type)) return { ok: false, error: errors.type };
  const fileId = input.fileId.toLowerCase();
  const type = input.type;
  const a = await admin(slug);
  if (!a.ok) return a;
  const { actor, userId } = a;

  const got = await arrived(actor, userId, { fileId, type, name: input.name, fallback: "letterhead", errors });
  if (!got.ok) return got;
  let picture: LetterheadPicture;
  try {
    picture = await letterheadPicture(got.bytes);
  } catch {
    return { ok: false, error: errors.unreadable };
  }

  if (!readings.check(actor.staffId).ok) return { ok: false, error: errors.tooMany };
  const read = await readLetterhead(picture);
  if (!read.ok) {
    readings.forget(actor.staffId);
    return { ok: false, error: read.reason === "no_key" ? errors.readUnavailable : errors.readFailed };
  }
  if (!read.reading.has_letterhead) return { ok: false, error: errors.noLetterhead };

  const found = letterheadWords(read.reading);

  // Each logo cut out, made ready like an upload and stored; a box that
  // gives no logo leaves the form's logo as it is.
  const keep = async (box: LogoBoxReading, which: string): Promise<ReadLogo | Refusal> => {
    const cut = await cutLogo(picture, box);
    if (!cut) return null;
    const prepared = await prepareLogo(cut, "image/png");
    if (!prepared.ok) return null;
    const stored = await storeLogo({ schoolId: actor.schoolId, userId, logo: prepared, name: `${which} from ${cleanFileName(String(input.name ?? "")) || "the letterhead"}` });
    if (!stored.ok) return failed(stored.where, stored.error);
    return { fileId: stored.fileId, src: stored.src };
  };
  const logo = await keep(read.reading.school_logo, "logo");
  if (logo && "ok" in logo) return logo;
  const boardLogo = found.preset === "two_logos" ? await keep(read.reading.board_logo, "board logo") : null;
  if (boardLogo && "ok" in boardLogo) return boardLogo;

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "document_settings",
    entityId: actor.schoolId,
    action: "document_settings.read",
    payload: {
      file: fileId,
      preset: found.preset,
      font: found.font,
      lines: found.lines.length,
      logo: logo !== null,
      board_logo: boardLogo !== null,
      model: read.model,
      input_tokens: read.usage.inputTokens,
      output_tokens: read.usage.outputTokens,
    },
  });
  return { ok: true, ...found, logo, boardLogo };
}

/** How long a link to the school's card lasts: it is opened once, as the review shows it. */
const CARD_LINK_SECONDS = 10 * 60;

export type ExampleView =
  | { ok: true; kind: "pdf" | "picture"; url: string; name: string }
  | { ok: true; kind: "word"; body: Record<string, unknown>; name: string }
  | Refusal;

/**
 * The school's own document a layout was made from (its card today, any of
 * its formats next), for the admin's review beside the draft Rahat made
 * from it (the documents' core, pull request 9): a ten-minute link to a PDF
 * or a photo, which the browser shows itself, or a Word file as it reads in
 * Rahat (its words and tables, as the Workspace shows it). The layout and the
 * file's row are read through the admin's own sign-in, so the database
 * decides (an example is readable only by its school's admin); only then is
 * the link made, or the file fetched, with the secret key. Nothing is stored
 * and no model is called.
 */
export async function exampleView(slug: string, input: { layoutId: string }): Promise<ExampleView> {
  const view = words.view;
  if (!UUID.test(String(input?.layoutId ?? ""))) return { ok: false, error: view.none };
  const a = await admin(slug);
  if (!a.ok) return a;
  const { supabase, schoolId } = a.actor;
  const layout = await supabase
    .from("document_layouts")
    .select("example_file_id")
    .eq("id", input.layoutId.toLowerCase())
    .eq("school_id", schoolId)
    .maybeSingle();
  if (layout.error) return failed("reading the layout", layout.error);
  if (!layout.data?.example_file_id) return { ok: false, error: view.none };
  const file = await supabase
    .from("files")
    .select("storage_path, content_type, original_name")
    .eq("id", layout.data.example_file_id)
    .eq("school_id", schoolId)
    .maybeSingle();
  if (file.error) return failed("reading the card's file", file.error);
  if (!file.data) return { ok: false, error: view.gone };
  const { storage_path: path, content_type: type, original_name: name } = file.data;
  try {
    const storage = createAdminClient().storage.from(WORKSPACE_BUCKET);
    if (type === WORD_TYPE) {
      const got = await storage.download(path);
      if (got.error || !got.data) return { ok: false, error: view.gone };
      const word = await readWord(new Uint8Array(await got.data.arrayBuffer()));
      return word.ok ? { ok: true, kind: "word", body: word.body, name } : { ok: false, error: view.unreadable };
    }
    if (type !== "application/pdf" && !isLetterheadPictureType(type)) return { ok: false, error: view.unreadable };
    const signed = await storage.createSignedUrl(path, CARD_LINK_SECONDS);
    if (signed.error || !signed.data) return { ok: false, error: view.gone };
    return { ok: true, kind: type === "application/pdf" ? "pdf" : "picture", url: signed.data.signedUrl, name };
  } catch (error) {
    return failed("opening the card", error);
  }
}
