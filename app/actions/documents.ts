"use server";

/**
 * The Workspace on the staff side (docs/documents-plan.md; the documents'
 * core brief, pull request 2): a member of staff makes a Rahat document
 * (blank, from a template, or from one of the school's documents in use,
 * filled in for a child they choose: the owner's answer 2a of 3 November
 * 2026), a Rahat sheet (the sheet plan, pull request 2) or a Rahat
 * presentation (the slides plan, pull request 2), saves it under
 * the lock with the version check, shares it by name, comments,
 * deletes and restores it, uploads files into their Workspace and opens them;
 * the admin hands a leaver's documents to a successor. The Workspace and the
 * document page call them (app/[school]/workspace, pull request 4); the
 * editor's saving line too (components/documents/editor/useDocumentSaving.ts).
 *
 * The database holds every rule (migration 20261101200000_documents_core.sql);
 * the checks here come first only so a refusal arrives in plain words
 * (lib/documents/words.ts). The secret key is used for two things only, each
 * after the person's own check: one-time upload links into the private bucket
 * workspace-files (the browser sends a file straight to storage, so 25 MB
 * never passes through Rahat's server), and reading a stored file, either to
 * fingerprint an upload that arrived or to make a ten-minute link to a file
 * the person's own read found.
 *
 * The school comes from the address (#34). A read that fails while checking
 * answers "Couldn't reach Rahat just now", never a wrong refusal (#142).
 */

import { createHash, randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import type { Json } from "@/lib/supabase/database.types";
import { createAdminClient } from "@/lib/supabase/admin";
import { recordEvent } from "@/lib/events";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction, type StaffActor } from "@/lib/school/staff-actor";
import {
  commentOnDocument,
  createDocument,
  createDocumentFromLayout,
  createUploadEntry,
  deleteDocument,
  handOverDocuments,
  lockDocument,
  recordUpload,
  refusalFor,
  renameDocument,
  resolveComment,
  restoreDocument,
  saveAsCopy,
  saveDocument,
  schoolSlidesTemplate,
  setSchoolSlidesTemplate,
  shareDocument,
  unlockDocument,
  unshareDocument,
  type DocumentsRefusal,
  type DocumentsResult,
  type RahatKind,
} from "@/lib/documents/operations";
import { arrivingPath, BODY_MAX_BYTES, storedBytes, COMMENT_MAX, FILE_LINK_SECONDS, TITLE_MAX, VERSION_NAME_MAX, WORKSPACE_BUCKET, cleanAnchor, cleanFileName, cleanText, isDocumentBody, isShareAccess, isUploadType, titleFromFileName, UPLOAD_MAX_BYTES, uploadPath, uploadProblem, type ShareAccess, type UploadType } from "@/lib/documents/rules";
import { DOCUMENTS_WORDS, FILE_WORDS, WORKSPACE_WORDS } from "@/lib/documents/words";
import { listVersions, readDocument, readVersion, type DocumentFile, type VersionEntry } from "@/lib/documents/reads";
import { checkDocumentBody } from "@/lib/documents/editor/schema";
import { topBlocks } from "@/lib/documents/editor/blocks";
import { CSV_TYPE, isSheetUpload, PDF_TYPE, POWERPOINT_UPLOAD_TYPE, WORD_TYPE } from "@/lib/documents/reading/kinds";
import { sheetFromCsv, sheetFromExcel, type ImportReport } from "@/lib/sheets/import";
import type { Place } from "@/app/[school]/students/place";
import { searchChildren } from "@/app/[school]/students/read";
import { todayInIndia } from "@/lib/attendance/register";
import { readCardRecords, readChildRecords, readSchoolRecords } from "@/lib/documents/card-records";
import { layoutNeeds } from "@/lib/documents/fields";
import { fillLayout } from "@/lib/documents/fill";
import { CERTIFICATE_REQUEST_WORDS } from "@/lib/documents/certificate-requests";
import { readCertificateRequests } from "@/lib/documents/certificate-request-reads";
import { readDocumentLayout } from "@/lib/documents/layouts";
import { isSchoolDocumentKind } from "@/lib/documents/school-documents";
import { readWord } from "@/lib/documents/reading/word";
import { checkSheet, emptySheet } from "@/lib/sheets/model";
import { sheetChartChoices, type SheetChartChoice } from "@/lib/slides/chart";
import { checkDeck, type Deck } from "@/lib/slides/model";
import { emptyDeck } from "@/lib/slides/edit";
import { deckFromPowerPoint, withPictures, type DeckImportReport } from "@/lib/slides/import";
import { slidePictureFile } from "@/lib/slides/import-pictures";
import { arrivedFile } from "@/lib/documents/arrived-file";

const words = DOCUMENTS_WORDS;

type Failure = { ok: false; error: string; reason?: DocumentsRefusal };

/** The person, in the school of the address, or why not. */
async function gate(slug: string): Promise<{ ok: true; actor: StaffActor } | Failure> {
  const result = await staffForAction(slug);
  if (result.ok) return result;
  return {
    ok: false,
    error: result.refusal === "sign_in" ? words.signIn : result.refusal === "not_staff" ? words.refusals.not_staff : words.refusals.try_again,
  };
}

/** The person's sign-in id, for the upload folder that is theirs alone. */
async function userIdOf(actor: StaffActor): Promise<string | null> {
  const {
    data: { user },
  } = await actor.supabase.auth.getUser();
  return user?.id ?? null;
}

function failed(refusal: DocumentsRefusal): Failure {
  return { ok: false, error: words.refusals[refusal], reason: refusal };
}

/** An operation's answer as the action's. */
function answer<T>(result: DocumentsResult<T>): { ok: true; value: T } | Failure {
  return result.ok ? result : failed(result.refusal);
}

/**
 * A body the person sent, as the editor's own schema writes it, or why not:
 * only Rahat's blocks, marks and attributes are ever saved
 * (lib/documents/editor/schema.ts). A sheet's cells are checked as the
 * sheet's own shape (lib/sheets/model.ts), and a presentation's slides as
 * the deck's (lib/slides/model.ts, every text box by the slide editor's own
 * schema); the database keeps each kind's body with its own kind
 * (migrations 20261110090000 and 20261112200000).
 */
function bodyToSave(body: unknown): { ok: true; body: Json; kind: RahatKind } | Failure {
  if (isSheetJson(body)) {
    const sheet = checkSheet(body);
    if (!sheet.ok) return { ok: false, error: words.sheetBody };
    if (!fitsBody(sheet.sheet)) return failed("body");
    return { ok: true, body: sheet.sheet as Json, kind: "sheet" };
  }
  if (bodyType(body) === "slides") {
    const deck = checkDeck(body);
    if (!deck.ok) return { ok: false, error: words.deckBody };
    if (!fitsBody(deck.deck)) return failed("body");
    return { ok: true, body: deck.deck as Json, kind: "slides" };
  }
  // Too large is said as too large, as the database says it, never as unreadable (#1590).
  if (!isDocumentBody(body)) return bodyType(body) === "doc" && !fitsBody(body) ? failed("body") : { ok: false, error: words.body };
  const checked = checkDocumentBody(body);
  if (!checked.ok) return { ok: false, error: checked.problem === "picture" ? words.picture : words.body };
  // Measured again: the schema fills attributes in, which makes the body larger (#1590).
  if (!fitsBody(checked.body)) return failed("body");
  return { ok: true, body: checked.body as Json, kind: "document" };
}

/** Whether a body says it is a sheet's, as the database tells them apart (documents_is_sheet_body()). */
function isSheetJson(body: unknown): boolean {
  return bodyType(body) === "sheet";
}

/** The kind a body says it is ("doc", "sheet", "slides"), as the database reads it. */
function bodyType(body: unknown): unknown {
  return typeof body === "object" && body !== null && !Array.isArray(body) ? (body as { type?: unknown }).type : undefined;
}

/** Whether a body is no larger than a version holds. */
function fitsBody(body: unknown): boolean {
  return storedBytes(body) <= BODY_MAX_BYTES;
}

/** The Workspace's pages show these lists; refreshed after a change to them. */
function refreshWorkspace() {
  revalidatePath("/[school]/workspace", "layout");
}

async function ledger(actor: StaffActor, documentId: string, action: string, payload: Json = {}) {
  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "workspace_document",
    entityId: documentId,
    action,
    payload,
  });
}

// ─── Making, saving, the lock ───────────────────────────────────────────────

/** A new, empty Rahat document (or a working template) in the person's own Workspace. */
export async function createWorkspaceDocument(
  slug: string,
  input: { title: string; isTemplate?: boolean },
): Promise<{ ok: true; value: string } | Failure> {
  const title = cleanText(input?.title, TITLE_MAX);
  if (!title) return { ok: false, error: words.title };
  const g = await gate(slug);
  if (!g.ok) return g;
  const made = answer(await createDocument(g.actor.supabase, { schoolId: g.actor.schoolId, title, isTemplate: input?.isTemplate === true }));
  if (!made.ok) return made;
  await ledger(g.actor, made.value, "document.created", { template: input?.isTemplate === true });
  refreshWorkspace();
  return made;
}

/** A new Rahat sheet, one empty tab called Sheet 1, in the person's own Workspace (the sheet plan, pull request 2). */
export async function createWorkspaceSheet(slug: string, input: { title: string }): Promise<{ ok: true; value: string } | Failure> {
  const title = cleanText(input?.title, TITLE_MAX);
  if (!title) return { ok: false, error: words.title };
  const g = await gate(slug);
  if (!g.ok) return g;
  const made = answer(await createDocument(g.actor.supabase, { schoolId: g.actor.schoolId, kind: "sheet", title, body: emptySheet() as Json }));
  if (!made.ok) return made;
  await ledger(g.actor, made.value, "document.created", { sheet: true });
  refreshWorkspace();
  return made;
}

/**
 * A new Rahat presentation, one title slide in the school's own theme, in
 * the person's own Workspace (the slides plan, pull request 2).
 */
export async function createWorkspaceDeck(slug: string, input: { title: string }): Promise<{ ok: true; value: string } | Failure> {
  const title = cleanText(input?.title, TITLE_MAX);
  if (!title) return { ok: false, error: words.title };
  const g = await gate(slug);
  if (!g.ok) return g;
  const made = answer(await createDocument(g.actor.supabase, { schoolId: g.actor.schoolId, kind: "slides", title, body: emptyDeck() as Json }));
  if (!made.ok) return made;
  await ledger(g.actor, made.value, "document.created", { slides: true });
  refreshWorkspace();
  return made;
}

/**
 * A copy of the school's slide template keeps its charts' numbers but not
 * which sheet each came from: that sheet is the admin's or the principal's
 * own, which the member of staff starting from the template usually cannot
 * open, so "Update chart" would only ever refuse them.
 */
function withoutChartLinks(deck: Deck): Deck {
  return {
    ...deck,
    slides: deck.slides.map((s) => ({
      ...s,
      boxes: s.boxes.map((b) => {
        if (b.kind !== "chart" || !b.from) return b;
        const rest = { ...b };
        delete rest.from;
        return rest;
      }),
    })),
  };
}

/**
 * New presentation › The school's slide template (the slides plan, pull
 * request 7): a copy of the template's newest version, under its title, in
 * the person's own Workspace, shared with nobody. school_slides_template()
 * hands it to the school's current staff alone, and its pictures are ones
 * they may all read (file_readable()), so create_document() keeps them as the
 * new presentation's. A template deleted meanwhile is answered in words.
 */
export async function createWorkspaceDeckFromSchoolTemplate(slug: string): Promise<{ ok: true; value: string } | Failure> {
  const g = await gate(slug);
  if (!g.ok) return g;
  if (!(await userIdOf(g.actor))) return { ok: false, error: words.signIn };
  const template = answer(await schoolSlidesTemplate(g.actor.supabase, g.actor.schoolId));
  if (!template.ok) return template;
  if (!template.value) return { ok: false, error: words.noSlidesTemplate };
  const checked = bodyToSave(template.value.body);
  if (!checked.ok || checked.kind !== "slides") return { ok: false, error: words.noSlidesTemplate };
  const made = answer(
    await createDocument(g.actor.supabase, { schoolId: g.actor.schoolId, kind: "slides", title: template.value.title, body: withoutChartLinks(checked.body as Deck) as Json }),
  );
  if (!made.ok) return made;
  await ledger(g.actor, made.value, "document.created", { slides: true, from_school_template: template.value.documentId });
  refreshWorkspace();
  return made;
}

/**
 * The admin or the principal makes one of their own presentations the
 * school's slide template, or stops using it as the template (the slides
 * plan, pull request 7; set_school_slides_template(), migration
 * 20261112200000, refuses anyone else and anything but their own deck).
 * Stopping clears the template only while it is still this presentation, as
 * read just before, so a colleague's choice made since the page opened is not
 * undone from it.
 */
export async function setSchoolSlidesTemplateTo(slug: string, input: { documentId: string; on: boolean }): Promise<{ ok: true; value: null } | Failure> {
  if (!isUuid(input?.documentId)) return { ok: false, error: words.gone };
  const g = await gate(slug);
  if (!g.ok) return g;
  if (!(await userIdOf(g.actor))) return { ok: false, error: words.signIn };
  if (!input.on) {
    const now = await g.actor.supabase.from("document_settings").select("slides_template_id").eq("school_id", g.actor.schoolId).maybeSingle();
    if (now.error) return failed(refusalFor(now.error, "reading the slide template"));
    if (now.data?.slides_template_id !== input.documentId) return { ok: true, value: null };
  }
  const set = await setSchoolSlidesTemplate(g.actor.supabase, { schoolId: g.actor.schoolId, documentId: input.on ? input.documentId : null });
  if (!set.ok) {
    if (set.refusal === "not_admin") return { ok: false, error: words.slidesTemplateNotAllowed, reason: "not_admin" };
    if (set.refusal === "kind") return { ok: false, error: words.slidesTemplateNotYours, reason: "kind" };
    return failed(set.refusal);
  }
  await ledger(g.actor, input.documentId, input.on ? "document.slides_template_set" : "document.slides_template_cleared");
  refreshWorkspace();
  revalidatePath("/[school]/admin", "layout");
  return { ok: true, value: null };
}

/**
 * A new Rahat sheet with the tabs, cells and charts Rahat wrote, in the
 * person's own Workspace, shared with nobody: what Rahat makes when asked to
 * (the sheet plan, pull request 6; lib/agent/changes/documents-run.ts). The
 * sheet is checked by its own shape and size, as a save is. Writing in the
 * person's own Workspace changes no record, so Rahat makes it without a tap,
 * with Undo on its card for 30 minutes. Answers the new sheet's id.
 */
export async function makeWorkspaceSheet(slug: string, input: { title: string; body: unknown }): Promise<{ ok: true; value: string } | Failure> {
  const title = cleanText(input?.title, TITLE_MAX);
  if (!title) return { ok: false, error: words.title };
  const checked = bodyToSave(input?.body);
  if (!checked.ok) return checked;
  if (checked.kind !== "sheet") return { ok: false, error: words.sheetBody };
  const g = await gate(slug);
  if (!g.ok) return g;
  const made = answer(await createDocument(g.actor.supabase, { schoolId: g.actor.schoolId, kind: "sheet", title, body: checked.body }));
  if (!made.ok) return made;
  await ledger(g.actor, made.value, "document.created", { sheet: true, by_rahat: true });
  refreshWorkspace();
  return made;
}

/**
 * A new Rahat presentation with the slides Rahat wrote, in the person's own
 * Workspace, shared with nobody (the slides plan, pull request 6; lib/agent/
 * changes/documents-run.ts), as makeWorkspaceSheet() makes a sheet: the deck
 * is checked by its own shape and size (every text box by the slide editor's
 * schema), as a save is, and made without a tap, with Undo on its card for
 * 30 minutes. Answers the new presentation's id.
 */
export async function makeWorkspaceDeck(slug: string, input: { title: string; body: unknown }): Promise<{ ok: true; value: string } | Failure> {
  const title = cleanText(input?.title, TITLE_MAX);
  if (!title) return { ok: false, error: words.title };
  const checked = bodyToSave(input?.body);
  if (!checked.ok) return checked;
  if (checked.kind !== "slides") return { ok: false, error: words.deckBody };
  const g = await gate(slug);
  if (!g.ok) return g;
  const made = answer(await createDocument(g.actor.supabase, { schoolId: g.actor.schoolId, kind: "slides", title, body: checked.body }));
  if (!made.ok) return made;
  await ledger(g.actor, made.value, "document.created", { slides: true, by_rahat: true });
  refreshWorkspace();
  return made;
}

/**
 * Save as a template: the document as last saved, kept as a working template
 * in the person's own Workspace, marked Template there, for New document to
 * offer (the owner's answer 3a, 2 November 2026). Anyone who may open a
 * Rahat document may keep a template of it, as they may keep a copy.
 * Answers the template's id.
 */
export async function saveWorkspaceDocumentAsTemplate(slug: string, input: { documentId: string }): Promise<{ ok: true; value: string } | Failure> {
  if (!isUuid(input?.documentId)) return { ok: false, error: words.gone };
  const g = await gate(slug);
  if (!g.ok) return g;
  const userId = await userIdOf(g.actor);
  if (!userId) return { ok: false, error: words.signIn };
  let view;
  try {
    view = await readDocument(g.actor.supabase, { schoolId: g.actor.schoolId, documentId: input.documentId, userId });
  } catch {
    return failed("try_again");
  }
  if (!view || view.deletedAt || view.kind !== "document") return { ok: false, error: words.gone, reason: "not_found" };
  const made = answer(
    await createDocument(g.actor.supabase, { schoolId: g.actor.schoolId, title: view.title, body: view.body ?? undefined, isTemplate: true }),
  );
  if (!made.ok) return made;
  await ledger(g.actor, made.value, "document.created", { template: true, from: input.documentId });
  refreshWorkspace();
  return made;
}

/**
 * New document from a template: a new document in the person's own
 * Workspace with the template's words as last saved. The template is one of
 * theirs or one shared with them (the database decides, through the read).
 * Answers the new document's id.
 */
export async function createWorkspaceDocumentFromTemplate(slug: string, input: { templateId: string }): Promise<{ ok: true; value: string } | Failure> {
  if (!isUuid(input?.templateId)) return { ok: false, error: words.gone };
  const g = await gate(slug);
  if (!g.ok) return g;
  const userId = await userIdOf(g.actor);
  if (!userId) return { ok: false, error: words.signIn };
  let view;
  try {
    view = await readDocument(g.actor.supabase, { schoolId: g.actor.schoolId, documentId: input.templateId, userId });
  } catch {
    return failed("try_again");
  }
  if (!view || view.deletedAt || view.kind !== "document" || !view.isTemplate) return { ok: false, error: words.gone, reason: "not_found" };
  const made = answer(await createDocument(g.actor.supabase, { schoolId: g.actor.schoolId, title: view.title, body: view.body ?? undefined }));
  if (!made.ok) return made;
  await ledger(g.actor, made.value, "document.created", { from_template: input.templateId });
  refreshWorkspace();
  return made;
}

/**
 * A new Rahat document in the person's own Workspace, named, blank or
 * started from one of their working templates (or one shared with them),
 * with words to start it with after the template's: what Rahat makes when
 * asked to (docs/documents-plan.md, create_file; lib/agent/changes/documents-run.ts).
 * The words are checked by the editor's own schema, as a save is, and the
 * template is read as the person, as New document reads it. Writing in the
 * person's own Workspace changes no record, so Rahat makes it without a
 * tap, with Undo on its card for 30 minutes. Answers the new document's id.
 */
export async function makeWorkspaceDocument(
  slug: string,
  input: { title: string; templateId: string | null; body: unknown | null },
): Promise<{ ok: true; value: string } | Failure> {
  const title = cleanText(input?.title, TITLE_MAX);
  if (!title) return { ok: false, error: words.title };
  const templateId = input?.templateId ?? null;
  if (templateId !== null && !isUuid(templateId)) return { ok: false, error: words.gone, reason: "not_found" };
  let added: Record<string, unknown>[] = [];
  if (input?.body !== null && input?.body !== undefined) {
    const checked = bodyToSave(input.body);
    if (!checked.ok) return checked;
    if (checked.kind !== "document") return { ok: false, error: words.body };
    added = topBlocks(checked.body);
  }
  const g = await gate(slug);
  if (!g.ok) return g;
  let start: Record<string, unknown>[] = [];
  if (templateId) {
    const userId = await userIdOf(g.actor);
    if (!userId) return { ok: false, error: words.signIn };
    let view;
    try {
      view = await readDocument(g.actor.supabase, { schoolId: g.actor.schoolId, documentId: templateId, userId });
    } catch {
      return failed("try_again");
    }
    if (!view || view.deletedAt || view.kind !== "document" || !view.isTemplate) return { ok: false, error: words.gone, reason: "not_found" };
    start = topBlocks(view.body);
  }
  const content = [...start, ...added];
  const body = content.length > 0 ? { type: "doc", content } : undefined;
  // Each part passed alone, so a template and the words together can only be too large.
  if (body && !isDocumentBody(body)) return failed("body");
  const made = answer(await createDocument(g.actor.supabase, { schoolId: g.actor.schoolId, title, body: body as Json | undefined }));
  if (!made.ok) return made;
  await ledger(g.actor, made.value, "document.created", { by_rahat: true, ...(templateId ? { from_template: templateId } : {}) });
  refreshWorkspace();
  return made;
}

/** A child New document can fill one of the school's documents for: who they are and where they are today. */
export type FormatChild = { id: string; name: string; admissionNo: string | null; where: string };

/** Where a child is today, in a few words beside their name. */
function whereToday(place: Place): string {
  const where = WORKSPACE_WORDS.fromFormat.where;
  if (place.kind === "never") return where.never;
  if (place.kind === "in") return place.label;
  return place.kind === "joins" ? where.joins(place.label) : where.last(place.label);
}

/**
 * Children to fill one of the school's documents for, by name or admission
 * number (the Students page's own search, app/[school]/students/read.ts),
 * read as the person: every member of staff finds the school's children,
 * as on the Students page.
 */
export async function workspaceChildSearch(
  slug: string,
  input: { q: string },
): Promise<{ ok: true; children: FormatChild[]; more: boolean } | Failure> {
  const q = String(input?.q ?? "").trim();
  if (q.length < 2 || q.length > 80) return { ok: true, children: [], more: false };
  const g = await gate(slug);
  if (!g.ok) return g;
  try {
    const found = await searchChildren(g.actor, q, todayInIndia());
    return {
      ok: true,
      children: found.children.map((c) => ({ id: c.id, name: c.name, admissionNo: c.admissionNo, where: whereToday(c.place) })),
      more: found.more,
    };
  } catch (error) {
    console.error("[documents] searching children failed:", error);
    return failed("try_again");
  }
}

/**
 * New document from one of the school's documents in use (the owner's
 * answer 2a of 3 November 2026): a new document in the person's own
 * Workspace, the school's page filled in from Rahat's records. A page about
 * a child is filled for the child chosen, as they stand today, or for the
 * term chosen when the page names a term's records (a transfer certificate's
 * attendance); a page naming no child, with the school's own records.
 *
 * Everything is read as the person, so each sees only what they may already
 * see: a date of birth or a parent's name the access rule keeps from them
 * comes back empty and prints "No record yet", as does a record Rahat does
 * not keep, for them to fill in; the number and date of issue say "Given
 * when issued" (issuing is pull request 10). Answers the new document's id.
 */
export async function createWorkspaceDocumentFromFormat(
  slug: string,
  input: { layoutId: string; studentId?: string | null; termId?: string | null },
): Promise<{ ok: true; value: string } | Failure> {
  const asked = formatAsked(input);
  if (!asked.ok) return asked;
  const g = await gate(slug);
  if (!g.ok) return g;
  if (!(await userIdOf(g.actor))) return { ok: false, error: words.signIn };
  const filled = await filledFormat(g.actor, asked);
  if (!filled.ok) return filled;
  const made = answer(
    await createDocumentFromLayout(g.actor.supabase, {
      schoolId: g.actor.schoolId,
      layoutId: filled.layoutId,
      studentId: filled.studentId,
      title: filled.title,
      body: filled.body,
    }),
  );
  if (!made.ok) return made;
  await ledger(g.actor, made.value, "document.created", filled.recorded);
  refreshWorkspace();
  return made;
}

/** What a person chose for one of the school's documents, its ids checked. */
type FormatAsked = { ok: true; layoutId: string; studentId: string | null; termId: string | null };

function formatAsked(input: { layoutId: string; studentId?: string | null; termId?: string | null }): FormatAsked | Failure {
  const fw = words.format;
  if (!isUuid(input?.layoutId)) return { ok: false, error: fw.gone };
  const studentId = input.studentId ? String(input.studentId).toLowerCase() : null;
  const termId = input.termId ? String(input.termId).toLowerCase() : null;
  if (studentId !== null && !isUuid(studentId)) return { ok: false, error: fw.childGone };
  if (termId !== null && !isUuid(termId)) return { ok: false, error: fw.term };
  return { ok: true, layoutId: input.layoutId.toLowerCase(), studentId, termId };
}

/**
 * One of the school's documents in use, filled in from the records the person may see, ready to be made.
 * One made for a family's request (`forRequest`) is about its child even when the page names no record of
 * theirs, so its session is the child's own: a child who has left had their last one, not the school's today.
 */
async function filledFormat(
  actor: StaffActor,
  { layoutId, studentId, termId }: FormatAsked,
  { forRequest = false }: { forRequest?: boolean } = {},
): Promise<{ ok: true; layoutId: string; studentId: string | null; title: string; body: Json; recorded: Record<string, Json> } | Failure> {
  const fw = words.format;
  const db = actor.supabase;
  const schoolId = actor.schoolId;
  const today = todayInIndia();
  let layout;
  try {
    layout = await readDocumentLayout(db, schoolId, layoutId);
  } catch (error) {
    console.error("[documents] reading the school's document failed:", error);
    return failed("try_again");
  }
  // Only a version in use: the admin reads drafts too, and a draft is not yet the school's.
  // A report card is made from its Section's cards (pull request 11), never here.
  if (!layout || layout.status !== "active" || !isSchoolDocumentKind(layout.kind)) return { ok: false, error: fw.gone };
  const needs = layoutNeeds(layout.body);
  if (needs.child && !studentId) return { ok: false, error: fw.child };
  if (needs.term && !termId) return { ok: false, error: fw.term };
  let records;
  try {
    records = needs.term
      ? await readCardRecords(db, schoolId, { studentId: studentId!, termId: termId!, today })
      : needs.child || forRequest
        ? await readChildRecords(db, schoolId, { studentId: studentId!, today })
        : null;
    // A child admitted but not yet placed in a Section has none; a page that names nothing of theirs needs only the school's.
    if (!records && !needs.child && !needs.term) records = await readSchoolRecords(db, schoolId, today);
  } catch (error) {
    console.error("[documents] reading the records failed:", error);
    return failed("try_again");
  }
  if (!records) return { ok: false, error: fw.noPlace };
  // The number and date of issue stay as chips, for Issue to fill (pull request 10).
  const body = bodyToSave(fillLayout(layout.body, records, { keepOnIssue: true }));
  if (!body.ok) return body;
  const child = needs.child ? (records.values["child.name"] ?? null) : null;
  const title = cleanText(fw.title(layout.name, child), TITLE_MAX) ?? cleanText(layout.name, TITLE_MAX)!;
  return {
    ok: true,
    layoutId: layout.id,
    studentId: needs.child ? studentId : null,
    title,
    body: body.body,
    recorded: {
      from_school_document: layout.id,
      ...(needs.child ? { student_id: studentId } : {}),
      ...(needs.term ? { term_id: termId } : {}),
    },
  };
}

/**
 * "Make certificate" on a family's request (the office plan's A3; migration
 * 20261223100000): the certificate, filled in for the child as New document
 * fills it, or a blank page when the school has none by that name, in the
 * person's own Workspace, and the request remembers it in the same step
 * (make_requested_certificate()). `insteadOf` is the document the person's
 * screen showed as started, so a colleague's newer one is never replaced
 * unseen. The child is the request's own, read here, never the browser's
 * word. Answers the new document's id.
 */
export async function makeRequestedCertificate(
  slug: string,
  input: { requestId: string; layoutId: string | null; termId?: string | null; insteadOf?: string | null },
): Promise<{ ok: true; value: string } | Failure> {
  const rw = CERTIFICATE_REQUEST_WORDS;
  if (!isUuid(input?.requestId)) return { ok: false, error: rw.errors.certificate_closed };
  const insteadOf = input.insteadOf ? String(input.insteadOf).toLowerCase() : null;
  if (insteadOf !== null && !isUuid(insteadOf)) return { ok: false, error: rw.errors.certificate_started };
  const g = await gate(slug);
  if (!g.ok) return g;
  if (!(await userIdOf(g.actor))) return { ok: false, error: words.signIn };
  let request;
  try {
    request = (await readCertificateRequests(g.actor)).find((r) => r.id === input.requestId.toLowerCase());
  } catch (error) {
    console.error("[documents] reading a family's certificate request failed:", error);
    return failed("try_again");
  }
  if (!request) return { ok: false, error: rw.errors.certificate_closed };

  // Named after the certificate and the child, or the certificate alone when both together are too long for a title.
  const titled = (certificate: string) => cleanText(rw.title(certificate, request.childName), TITLE_MAX) ?? cleanText(certificate, TITLE_MAX)!;
  let page: { layoutId: string | null; title: string; body: Json; recorded: Record<string, Json> };
  if (input.layoutId) {
    const asked = formatAsked({ layoutId: input.layoutId, studentId: request.studentId, termId: input.termId });
    if (!asked.ok) return asked;
    const filled = await filledFormat(g.actor, asked, { forRequest: true });
    if (!filled.ok) return filled;
    // A certificate whose page names no record of the child is still about the request's child.
    page = filled.studentId
      ? filled
      : { ...filled, title: titled(filled.title), recorded: { ...filled.recorded, student_id: request.studentId } };
  } else {
    page = { layoutId: null, title: titled(request.certificate), body: null, recorded: { student_id: request.studentId } };
  }
  const { data, error } = await g.actor.supabase.rpc("make_requested_certificate", {
    p_request: request.id,
    p_layout: page.layoutId,
    p_title: page.title,
    p_body: page.body,
    p_instead_of: insteadOf,
  });
  if (error || !data) {
    const hint = error?.hint as keyof typeof rw.errors | null | undefined;
    if (hint && hint in rw.errors) return { ok: false, error: rw.errors[hint] };
    return failed(refusalFor(error ?? { message: "no document" }, "make_requested_certificate"));
  }
  await ledger(g.actor, data, "document.created", { ...page.recorded, certificate_request: request.id });
  refreshWorkspace();
  revalidatePath(`/${slug}/students/${request.studentId}`);
  return { ok: true, value: data };
}

/**
 * Takes or renews the lock, for two minutes. A refusal with the reason
 * "locked" means someone else is editing: the screen asks before trying
 * again with takeOver.
 */
export async function lockWorkspaceDocument(
  slug: string,
  input: { documentId: string; takeOver?: boolean },
): Promise<{ ok: true; value: string } | Failure> {
  if (!isUuid(input?.documentId)) return { ok: false, error: words.gone };
  const g = await gate(slug);
  if (!g.ok) return g;
  return answer(await lockDocument(g.actor.supabase, input.documentId, input.takeOver === true));
}

export async function unlockWorkspaceDocument(slug: string, input: { documentId: string }): Promise<{ ok: true } | Failure> {
  if (!isUuid(input?.documentId)) return { ok: false, error: words.gone };
  const g = await gate(slug);
  if (!g.ok) return g;
  const done = answer(await unlockDocument(g.actor.supabase, input.documentId));
  return done.ok ? { ok: true } : done;
}

/**
 * Saves a new version on top of the one the person last saw, while they
 * hold the lock. The reason "stale" means someone saved first: the screen
 * offers saveWorkspaceDocumentAsCopy. Answers the new version's number.
 */
export async function saveWorkspaceDocument(
  slug: string,
  input: { documentId: string; seenVersion: number; body: unknown; name?: string | null },
): Promise<{ ok: true; value: number } | Failure> {
  if (!isUuid(input?.documentId)) return { ok: false, error: words.gone };
  if (!Number.isInteger(input?.seenVersion) || input.seenVersion < 0) return { ok: false, error: words.body };
  const body = bodyToSave(input?.body);
  if (!body.ok) return body;
  let name: string | null = null;
  if (input.name !== undefined && input.name !== null && String(input.name).trim() !== "") {
    name = cleanText(input.name, VERSION_NAME_MAX);
    if (!name) return { ok: false, error: words.versionName };
  }
  const g = await gate(slug);
  if (!g.ok) return g;
  return answer(
    await saveDocument(g.actor.supabase, { documentId: input.documentId, seenVersion: input.seenVersion, body: body.body, name }),
  );
}

/**
 * The person's words kept as a new document in their own Workspace, named
 * "<title> (copy)": after a save was refused because someone saved first,
 * or from a document they may only view. When the document can no longer be
 * opened (deleted, or no longer shared), the title the page showed names the
 * copy, so the words on screen are still kept. Answers the copy's id.
 */
export async function saveWorkspaceDocumentAsCopy(
  slug: string,
  input: { documentId: string; body: unknown; title?: string },
): Promise<{ ok: true; value: string } | Failure> {
  if (!isUuid(input?.documentId)) return { ok: false, error: words.gone };
  const body = bodyToSave(input?.body);
  if (!body.ok) return body;
  const g = await gate(slug);
  if (!g.ok) return g;
  // The title, read as the person: a document they may open.
  const doc = await g.actor.supabase
    .from("workspace_documents")
    .select("title")
    .eq("id", input.documentId)
    .eq("school_id", g.actor.schoolId)
    .maybeSingle();
  if (doc.error) return failed("try_again");
  const title = doc.data?.title ?? cleanText(input.title, TITLE_MAX);
  if (!title) return { ok: false, error: words.gone };
  const made = answer(await saveAsCopy(g.actor.supabase, { schoolId: g.actor.schoolId, title, body: body.body, kind: body.kind }));
  if (!made.ok) return made;
  await ledger(g.actor, made.value, "document.created", { copy_of: input.documentId });
  refreshWorkspace();
  return made;
}

// ─── Reads the document page makes after it has opened ─────────────────────

/** The newest saved version, for the page about to edit (after taking the lock) or showing a colleague's save. */
export async function workspaceNewest(
  slug: string,
  input: { documentId: string },
): Promise<{ ok: true; value: { versionNo: number; body: Json | null; savedAt: string | null; editingBy: string | null } } | Failure> {
  if (!isUuid(input?.documentId)) return { ok: false, error: words.gone };
  const g = await gate(slug);
  if (!g.ok) return g;
  const userId = await userIdOf(g.actor);
  if (!userId) return { ok: false, error: words.signIn };
  try {
    const view = await readDocument(g.actor.supabase, { schoolId: g.actor.schoolId, documentId: input.documentId, userId });
    if (!view || view.deletedAt) return { ok: false, error: words.gone, reason: "not_found" };
    return {
      ok: true,
      value: { versionNo: view.versionNo, body: view.body, savedAt: view.savedAt, editingBy: view.lock && !view.lock.byMe ? view.lock.name : null },
    };
  } catch {
    return failed("try_again");
  }
}

/** The document's versions, newest first, for the Versions panel. */
export async function workspaceVersions(slug: string, input: { documentId: string }): Promise<{ ok: true; value: VersionEntry[] } | Failure> {
  if (!isUuid(input?.documentId)) return { ok: false, error: words.gone };
  const g = await gate(slug);
  if (!g.ok) return g;
  const userId = await userIdOf(g.actor);
  if (!userId) return { ok: false, error: words.signIn };
  try {
    return { ok: true, value: await listVersions(g.actor.supabase, { schoolId: g.actor.schoolId, documentId: input.documentId, userId }) };
  } catch {
    return failed("try_again");
  }
}

/** One saved version's body, to look at it (row-level security decides who may). */
export async function workspaceVersion(slug: string, input: { documentId: string; versionNo: number }): Promise<{ ok: true; value: Json } | Failure> {
  if (!isUuid(input?.documentId)) return { ok: false, error: words.gone };
  if (!Number.isInteger(input?.versionNo) || input.versionNo < 1) return { ok: false, error: words.version };
  const g = await gate(slug);
  if (!g.ok) return g;
  try {
    const body = await readVersion(g.actor.supabase, input.documentId, input.versionNo);
    return body === null ? { ok: false, error: words.version } : { ok: true, value: body };
  } catch {
    return failed("try_again");
  }
}

export async function renameWorkspaceDocument(slug: string, input: { documentId: string; title: string }): Promise<{ ok: true } | Failure> {
  if (!isUuid(input?.documentId)) return { ok: false, error: words.gone };
  const title = cleanText(input?.title, TITLE_MAX);
  if (!title) return { ok: false, error: words.title };
  const g = await gate(slug);
  if (!g.ok) return g;
  const done = answer(await renameDocument(g.actor.supabase, input.documentId, title));
  if (!done.ok) return done;
  refreshWorkspace();
  return { ok: true };
}

// ─── Sharing and comments ───────────────────────────────────────────────────

/** The owner shares by name, to view or to edit, with one of the school's current staff. Sharing again changes the access. */
export async function shareWorkspaceDocument(
  slug: string,
  input: { documentId: string; userId: string; access: ShareAccess },
): Promise<{ ok: true } | Failure> {
  if (!isUuid(input?.documentId)) return { ok: false, error: words.gone };
  if (!isUuid(input?.userId)) return { ok: false, error: words.person };
  if (!isShareAccess(input?.access)) return { ok: false, error: words.access };
  const g = await gate(slug);
  if (!g.ok) return g;
  const done = answer(await shareDocument(g.actor.supabase, input.documentId, input.userId, input.access));
  if (!done.ok) return done;
  await ledger(g.actor, input.documentId, "document.shared", { with: input.userId, access: input.access });
  refreshWorkspace();
  return { ok: true };
}

/** The owner stops sharing with someone, or the person removes a document shared with them from their list. */
export async function unshareWorkspaceDocument(slug: string, input: { documentId: string; userId: string }): Promise<{ ok: true } | Failure> {
  if (!isUuid(input?.documentId)) return { ok: false, error: words.gone };
  if (!isUuid(input?.userId)) return { ok: false, error: words.person };
  const g = await gate(slug);
  if (!g.ok) return g;
  const done = answer(await unshareDocument(g.actor.supabase, input.documentId, input.userId));
  if (!done.ok) return done;
  await ledger(g.actor, input.documentId, "document.unshared", { with: input.userId });
  refreshWorkspace();
  return { ok: true };
}

/** A comment anchored outside the document (the block and the words it quotes), or a reply to one. */
export async function commentOnWorkspaceDocument(
  slug: string,
  input: { documentId: string; body: string; anchor?: unknown; parentId?: string | null },
): Promise<{ ok: true; value: string } | Failure> {
  if (!isUuid(input?.documentId)) return { ok: false, error: words.gone };
  const body = typeof input?.body === "string" ? input.body.trim() : "";
  if (body === "" || body.length > COMMENT_MAX) return { ok: false, error: words.comment };
  const anchor = cleanAnchor(input?.anchor);
  if (!anchor) return { ok: false, error: words.anchor };
  if (input.parentId !== undefined && input.parentId !== null && !isUuid(input.parentId)) return { ok: false, error: words.comment };
  const g = await gate(slug);
  if (!g.ok) return g;
  const made = answer(await commentOnDocument(g.actor.supabase, { documentId: input.documentId, body, anchor, parentId: input.parentId ?? null }));
  if (!made.ok) return made;
  refreshWorkspace();
  return made;
}

export async function resolveWorkspaceComment(slug: string, input: { commentId: string }): Promise<{ ok: true } | Failure> {
  if (!isUuid(input?.commentId)) return failed("comment");
  const g = await gate(slug);
  if (!g.ok) return g;
  const done = answer(await resolveComment(g.actor.supabase, input.commentId));
  if (!done.ok) return done;
  refreshWorkspace();
  return { ok: true };
}

// ─── Deleting, restoring, handing over ──────────────────────────────────────

export async function deleteWorkspaceDocument(slug: string, input: { documentId: string }): Promise<{ ok: true } | Failure> {
  if (!isUuid(input?.documentId)) return { ok: false, error: words.gone };
  const g = await gate(slug);
  if (!g.ok) return g;
  const done = answer(await deleteDocument(g.actor.supabase, input.documentId));
  if (!done.ok) return done;
  await ledger(g.actor, input.documentId, "document.deleted");
  refreshWorkspace();
  return { ok: true };
}

export async function restoreWorkspaceDocument(slug: string, input: { documentId: string }): Promise<{ ok: true } | Failure> {
  if (!isUuid(input?.documentId)) return { ok: false, error: words.gone };
  const g = await gate(slug);
  if (!g.ok) return g;
  const done = answer(await restoreDocument(g.actor.supabase, input.documentId));
  if (!done.ok) return done;
  await ledger(g.actor, input.documentId, "document.restored");
  refreshWorkspace();
  return { ok: true };
}

/** The admin hands the documents of someone who has left to a member of current staff (decision 19), every one except a letter about a member of staff, which stays where it is (20261203090000). Answers how many moved. */
export async function handOverWorkspaceDocuments(
  slug: string,
  input: { fromUserId: string; toUserId: string },
): Promise<{ ok: true; value: number } | Failure> {
  if (!isUuid(input?.fromUserId) || !isUuid(input?.toUserId) || input.fromUserId === input.toUserId) return { ok: false, error: words.person };
  const g = await gate(slug);
  if (!g.ok) return g;
  const moved = answer(
    await handOverDocuments(g.actor.supabase, { schoolId: g.actor.schoolId, fromUserId: input.fromUserId, toUserId: input.toUserId }),
  );
  if (!moved.ok) return moved;
  await recordEvent(g.actor.supabase, {
    schoolId: g.actor.schoolId,
    actorId: g.actor.staffId,
    entityType: "school",
    entityId: g.actor.schoolId,
    action: "documents.handed_over",
    payload: { from: input.fromUserId, to: input.toUserId, count: moved.value },
  });
  refreshWorkspace();
  return moved;
}

// ─── Uploads and stored files ───────────────────────────────────────────────

export type UploadLink = { fileId: string; path: string; token: string };

/**
 * One-time upload links into the person's own folder of workspace-files,
 * made with the secret key once the person is found to be current staff
 * here. The browser sends each file straight to storage with its link
 * (uploadToSignedUrl), then calls recordWorkspaceUploads.
 */
export async function workspaceUploadLinks(
  slug: string,
  input: { files: { type: string; size: number }[] },
): Promise<{ ok: true; value: UploadLink[] } | Failure> {
  const files = (Array.isArray(input?.files) ? input.files : []).map((f) => ({ type: String(f?.type ?? ""), size: Number(f?.size ?? 0) }));
  const problem = uploadProblem(files);
  if (problem) return { ok: false, error: words.upload[problem] };
  const g = await gate(slug);
  if (!g.ok) return g;
  const userId = await userIdOf(g.actor);
  if (!userId) return { ok: false, error: words.signIn };

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch (e) {
    console.error("[documents] admin client unavailable:", e);
    return { ok: false, error: words.unavailable };
  }
  try {
    const links = await Promise.all(
      files.map(async (f) => {
        const fileId = randomUUID();
        const path = uploadPath(g.actor.schoolId, userId, fileId, f.type as UploadType);
        const signed = await admin.storage.from(WORKSPACE_BUCKET).createSignedUploadUrl(arrivingPath(path));
        if (signed.error || !signed.data) throw signed.error ?? new Error("no upload link");
        return { fileId, path: arrivingPath(path), token: signed.data.token };
      }),
    );
    return { ok: true, value: links };
  } catch (e) {
    console.error("[documents] couldn't make upload links:", e);
    return { ok: false, error: words.uploadStart };
  }
}

export type RecordedUpload = { fileId: string; documentId: string };

/**
 * Records the files that arrived and puts each in the person's Workspace.
 * Rahat's server reads each file's bytes from storage to compute its
 * fingerprint (sha256), so the fingerprint is never the browser's word; the
 * database then checks the file is in the person's own folder and takes its
 * size and type from storage, not from the browser. A file that did not
 * arrive is answered in `failed`, and the rest are kept.
 */
export async function recordWorkspaceUploads(
  slug: string,
  input: { files: { fileId: string; type: string; name: string }[] },
): Promise<{ ok: true; value: { added: RecordedUpload[]; failed: { fileId: string; error: string }[] } } | Failure> {
  const files = Array.isArray(input?.files) ? input.files : [];
  if (files.length === 0) return { ok: false, error: words.upload.none };
  if (uploadProblem(files.map((f) => ({ type: String(f?.type ?? ""), size: 1 }))) === "too_many") return { ok: false, error: words.upload.too_many };
  if (files.some((f) => !isUuid(f?.fileId) || !isUploadType(f?.type))) return { ok: false, error: words.uploadArrived };
  const g = await gate(slug);
  if (!g.ok) return g;
  const userId = await userIdOf(g.actor);
  if (!userId) return { ok: false, error: words.signIn };

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch (e) {
    console.error("[documents] admin client unavailable:", e);
    return { ok: false, error: words.unavailable };
  }

  const added: RecordedUpload[] = [];
  const failures: { fileId: string; error: string }[] = [];
  // One at a time: each file is up to 25 MB in memory while it is fingerprinted.
  for (const f of files) {
    const name = cleanFileName(f.name);
    const path = uploadPath(g.actor.schoolId, userId, f.fileId, f.type as UploadType);
    const arrived = await arrivedFile(path, f.type, { maxBytes: UPLOAD_MAX_BYTES, anyFile: true });
    if (!arrived.ok) {
      failures.push({ fileId: f.fileId, error: arrived.why === "size" ? words.upload.size : arrived.why === "notThat" ? words.photoUnreadable : words.uploadArrived });
      continue;
    }
    const sha256 = createHash("sha256").update(arrived.bytes).digest("hex");
    const recorded = await recordUpload(g.actor.supabase, { schoolId: g.actor.schoolId, fileId: f.fileId, originalName: name, sha256 });
    if (!recorded.ok) {
      failures.push({ fileId: f.fileId, error: words.refusals[recorded.refusal] });
      continue;
    }
    const entry = await createUploadEntry(g.actor.supabase, { schoolId: g.actor.schoolId, title: titleFromFileName(name), fileId: f.fileId });
    if (!entry.ok) {
      failures.push({ fileId: f.fileId, error: words.refusals[entry.refusal] });
      continue;
    }
    added.push({ fileId: f.fileId, documentId: entry.value });
    await ledger(g.actor, entry.value, "document.uploaded", { type: f.type });
  }
  if (added.length > 0) refreshWorkspace();
  return { ok: true, value: { added, failed: failures } };
}

/**
 * Records a picture the person sent for a slide (the slides plan, pull
 * request 3), as recordWorkspaceUploads records an upload, but puts nothing
 * in their Workspace: the picture is the deck's, which keeps the file's id,
 * and save_document() notes it in deck_pictures so whoever may open the deck
 * sees it and the clock keeps it while the deck exists. Answers the file's id
 * and a ten-minute link to show it at once.
 */
export async function recordSlidePicture(
  slug: string,
  input: { fileId: string; type: string; name: string },
): Promise<{ ok: true; value: { fileId: string; url: string } } | Failure> {
  if (!isUuid(input?.fileId) || !isUploadType(input?.type) || !String(input.type).startsWith("image/")) return { ok: false, error: words.uploadArrived };
  const g = await gate(slug);
  if (!g.ok) return g;
  const userId = await userIdOf(g.actor);
  if (!userId) return { ok: false, error: words.signIn };

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch (e) {
    console.error("[documents] admin client unavailable:", e);
    return { ok: false, error: words.unavailable };
  }
  const path = uploadPath(g.actor.schoolId, userId, input.fileId, input.type as UploadType);
  const arrived = await arrivedFile(path, input.type, { maxBytes: UPLOAD_MAX_BYTES, anyFile: true });
  if (!arrived.ok) return { ok: false, error: arrived.why === "size" ? words.upload.size : arrived.why === "notThat" ? words.photoUnreadable : words.uploadArrived };
  const sha256 = createHash("sha256").update(arrived.bytes).digest("hex");
  const recorded = await recordUpload(g.actor.supabase, { schoolId: g.actor.schoolId, fileId: input.fileId, originalName: cleanFileName(input.name), sha256 });
  if (!recorded.ok) return failed(recorded.refusal);
  const signed = await admin.storage.from(WORKSPACE_BUCKET).createSignedUrl(path, FILE_LINK_SECONDS);
  if (signed.error || !signed.data) {
    console.error("[documents] couldn't make a picture's link:", signed.error);
    return failed("try_again");
  }
  return { ok: true, value: { fileId: input.fileId, url: signed.data.signedUrl } };
}

/** The most pictures one call makes links for: a deck's slides rarely show more. */
const PICTURE_LINKS_MAX = 100;

/**
 * Ten-minute links to the pictures a deck shows, by file id, for the slide
 * editor to draw them. The person's own read of each file's row decides, as
 * for workspaceFileLink (file_readable(): their own upload, or a picture of a
 * deck they may open); a picture they may not read is left out, and the
 * editor shows its place instead.
 */
export async function slidePictureLinks(slug: string, input: { fileIds: string[] }): Promise<{ ok: true; value: Record<string, string> } | Failure> {
  const ids = [...new Set((Array.isArray(input?.fileIds) ? input.fileIds : []).filter(isUuid))].slice(0, PICTURE_LINKS_MAX);
  if (ids.length === 0) return { ok: true, value: {} };
  const g = await gate(slug);
  if (!g.ok) return g;
  const files = await g.actor.supabase.from("files").select("id, storage_path, content_type").in("id", ids).eq("school_id", g.actor.schoolId);
  if (files.error) return failed("try_again");
  const pictures = (files.data ?? []).filter((f) => f.content_type.startsWith("image/"));
  if (pictures.length === 0) return { ok: true, value: {} };
  try {
    const signed = await createAdminClient()
      .storage.from(WORKSPACE_BUCKET)
      .createSignedUrls(
        pictures.map((f) => f.storage_path),
        FILE_LINK_SECONDS,
      );
    if (signed.error || !signed.data) throw signed.error ?? new Error("no links");
    const byPath = new Map(signed.data.map((l) => [l.path, l.signedUrl]));
    const value: Record<string, string> = {};
    for (const f of pictures) {
      const url = byPath.get(f.storage_path);
      if (url) value[f.id] = url;
    }
    return { ok: true, value };
  } catch (e) {
    console.error("[documents] couldn't make pictures' links:", e);
    return failed("try_again");
  }
}

export type WorkspacePicture = { fileId: string; title: string; url: string };

/**
 * The pictures in the person's Workspace, their own uploads and those shared
 * with them, newest first, each with a ten-minute link, to put one on a
 * slide. The person's own reads decide what is listed.
 */
export async function workspacePictures(slug: string): Promise<{ ok: true; value: WorkspacePicture[] } | Failure> {
  const g = await gate(slug);
  if (!g.ok) return g;
  const docs = await g.actor.supabase
    .from("workspace_documents")
    .select("title, file_id")
    .eq("school_id", g.actor.schoolId)
    .eq("kind", "upload")
    .is("deleted_at", null)
    .order("updated_at", { ascending: false })
    .limit(200);
  if (docs.error) return failed("try_again");
  const rows = (docs.data ?? []).filter((d): d is { title: string; file_id: string } => typeof d.file_id === "string");
  if (rows.length === 0) return { ok: true, value: [] };
  const links = await slidePictureLinks(slug, { fileIds: rows.map((r) => r.file_id).slice(0, PICTURE_LINKS_MAX) });
  if (!links.ok) return links;
  return {
    ok: true,
    value: rows.flatMap((r) => (links.value[r.file_id] ? [{ fileId: r.file_id, title: r.title, url: links.value[r.file_id]! }] : [])),
  };
}

export type SheetForSlides = { documentId: string; title: string };

/**
 * The sheets the person may open, their own and those shared with them,
 * newest first, to take a chart from for a slide (the slides plan, pull
 * request 3). Their own reads decide what is listed.
 */
export async function sheetsForSlides(slug: string): Promise<{ ok: true; value: SheetForSlides[] } | Failure> {
  const g = await gate(slug);
  if (!g.ok) return g;
  const docs = await g.actor.supabase
    .from("workspace_documents")
    .select("id, title")
    .eq("school_id", g.actor.schoolId)
    .eq("kind", "sheet")
    .is("deleted_at", null)
    .order("updated_at", { ascending: false })
    .limit(100);
  if (docs.error) return failed("try_again");
  return { ok: true, value: (docs.data ?? []).map((d) => ({ documentId: d.id, title: d.title })) };
}

/**
 * What each chart of one sheet shows now, from its newest saved version, for
 * a slide to keep a copy of (lib/slides/chart.ts): to add one, or for
 * "Update chart". Only a sheet the person may open answers.
 */
export async function sheetChartsForSlides(
  slug: string,
  input: { documentId: string },
): Promise<{ ok: true; value: { title: string; charts: SheetChartChoice[] } } | Failure> {
  if (!isUuid(input?.documentId)) return { ok: false, error: words.gone };
  const g = await gate(slug);
  if (!g.ok) return g;
  const userId = await userIdOf(g.actor);
  if (!userId) return { ok: false, error: words.signIn };
  let view: Awaited<ReturnType<typeof readDocument>>;
  try {
    view = await readDocument(g.actor.supabase, { schoolId: g.actor.schoolId, documentId: input.documentId, userId });
  } catch {
    return failed("try_again");
  }
  if (!view || view.deletedAt || view.kind !== "sheet") return { ok: false, error: words.gone, reason: "not_found" };
  const sheet = checkSheet(view.body ?? emptySheet());
  if (!sheet.ok) return { ok: true, value: { title: view.title, charts: [] } };
  return { ok: true, value: { title: view.title, charts: sheetChartChoices(sheet.sheet) } };
}

/**
 * A ten-minute link to a stored file the person may read: their own upload,
 * a file in a document they may open, the school's logo, or an issued PDF
 * they may read. The person's own read of the file's row decides
 * (file_readable()); only then is the link made with the secret key. With
 * download, the link saves the file under its original name.
 */
export async function workspaceFileLink(
  slug: string,
  input: { fileId: string; download?: boolean },
): Promise<{ ok: true; value: string } | Failure> {
  if (!isUuid(input?.fileId)) return { ok: false, error: words.fileGone };
  const g = await gate(slug);
  if (!g.ok) return g;
  const file = await g.actor.supabase
    .from("files")
    .select("storage_path, original_name")
    .eq("id", input.fileId)
    .eq("school_id", g.actor.schoolId)
    .maybeSingle();
  if (file.error) return failed("try_again");
  if (!file.data) return { ok: false, error: words.fileGone };
  try {
    const signed = await createAdminClient()
      .storage.from(WORKSPACE_BUCKET)
      .createSignedUrl(file.data.storage_path, FILE_LINK_SECONDS, input.download ? { download: file.data.original_name } : undefined);
    if (signed.error || !signed.data) throw signed.error ?? new Error("no link");
    return { ok: true, value: signed.data.signedUrl };
  } catch (e) {
    console.error("[documents] couldn't make a file link:", e);
    return failed("try_again");
  }
}

export type MadeDocument = { documentId: string; picturesLeftOut: number };

/**
 * The bytes of an upload of the person's own, of a kind `wanted` takes, for
 * making a Rahat document or sheet from it. Only the person who uploaded the
 * file may do this, as create_document() holds; a colleague it was shared
 * with saves the file and uploads their own copy.
 */
async function ownUploadBytes(
  slug: string,
  documentId: string,
  wanted: (contentType: string) => boolean,
  notWanted: string,
): Promise<(OwnUpload & { bytes: Uint8Array }) | Failure> {
  const own = await ownUpload(slug, documentId, wanted, notWanted);
  if (!own.ok) return own;
  const { schoolId, supabase } = own.actor;
  const row = await supabase.from("files").select("storage_path").eq("id", own.view.file.id).eq("school_id", schoolId).maybeSingle();
  if (row.error) return failed("try_again");
  if (!row.data) return { ok: false, error: words.fileGone };
  try {
    const got = await createAdminClient().storage.from(WORKSPACE_BUCKET).download(row.data.storage_path);
    if (got.error || !got.data) throw got.error ?? new Error("no file");
    return { ...own, bytes: new Uint8Array(await got.data.arrayBuffer()) };
  } catch (e) {
    console.error("[documents] couldn't fetch the upload:", e);
    return failed("try_again");
  }
}

type OwnUpload = { ok: true; actor: StaffActor; userId: string; view: NonNullable<Awaited<ReturnType<typeof readDocument>>> & { file: NonNullable<DocumentFile> } };

/** The person's own upload of a kind that can be made into something, or why not: the same rule for every kind of file. */
async function ownUpload(slug: string, documentId: string, wanted: (contentType: string) => boolean, notWanted: string): Promise<OwnUpload | Failure> {
  if (!isUuid(documentId)) return { ok: false, error: words.gone };
  const g = await gate(slug);
  if (!g.ok) return g;
  const userId = await userIdOf(g.actor);
  if (!userId) return { ok: false, error: words.signIn };
  const { schoolId, supabase } = g.actor;

  let view: Awaited<ReturnType<typeof readDocument>>;
  try {
    view = await readDocument(supabase, { schoolId, documentId, userId });
  } catch {
    return failed("try_again");
  }
  if (!view) return { ok: false, error: words.gone };
  const file = view.file;
  if (view.kind !== "upload" || !file || !wanted(file.contentType)) return { ok: false, error: notWanted };
  if (view.deletedAt) return failed("deleted");
  if (view.access !== "own") return { ok: false, error: FILE_WORDS.notYourUpload };
  return { ok: true, actor: g.actor, userId, view: { ...view, file } };
}

/**
 * "Make a Rahat document" from an uploaded Word file (the documents' core,
 * pull request 6): the file is read into Rahat's own blocks, as its page
 * shows it (lib/documents/reading/word.ts), and saved as a new document in
 * the person's own Workspace, with the original kept beside it
 * (workspace_documents.file_id). The upload stays where it was.
 */
export async function makeDocumentFromUpload(slug: string, input: { documentId: string }): Promise<{ ok: true; value: MadeDocument } | Failure> {
  const got = await ownUploadBytes(slug, input?.documentId, (type) => type === WORD_TYPE, FILE_WORDS.notWord);
  if (!got.ok) return got;
  const { actor, view, bytes } = got;

  const read = await readWord(bytes);
  if (!read.ok) return { ok: false, error: read.problem === "too_large" ? FILE_WORDS.wordTooLarge : FILE_WORDS.unreadable };
  const made = await createDocument(actor.supabase, { schoolId: actor.schoolId, title: view.title, body: read.body as Json, fileId: view.file.id });
  if (!made.ok) return failed(made.refusal);
  await ledger(actor, made.value, "document.made_from_upload", { from: view.id });
  refreshWorkspace();
  return { ok: true, value: { documentId: made.value, picturesLeftOut: read.picturesLeftOut } };
}

/**
 * "Make a Rahat document" from an uploaded PDF (audit F-271). The person's own
 * browser has read the PDF into blocks (lib/documents/reading/pdf.ts), so the
 * file is not fetched here; what it read is checked by the document's own
 * rules, as every page the editor saves is, and anything they do not know (a
 * link, a script, a picture kept elsewhere) is refused. The document is saved
 * in the person's own Workspace with the PDF kept beside it, unchanged.
 */
export async function makeDocumentFromPdf(slug: string, input: { documentId: string; body: unknown }): Promise<{ ok: true; value: { documentId: string } } | Failure> {
  const own = await ownUpload(slug, input?.documentId, (type) => type === PDF_TYPE, FILE_WORDS.notPdf);
  if (!own.ok) return own;
  const { actor, view } = own;

  const read = checkDocumentBody(input.body);
  if (!read.ok) return { ok: false, error: FILE_WORDS.unreadable };
  if (!fitsBody(read.body)) return { ok: false, error: FILE_WORDS.pdfProblems.too_large };
  const made = await createDocument(actor.supabase, { schoolId: actor.schoolId, title: view.title, body: read.body as Json, fileId: view.file.id });
  if (!made.ok) return failed(made.refusal);
  await ledger(actor, made.value, "document.made_from_upload", { from: view.id });
  refreshWorkspace();
  return { ok: true, value: { documentId: made.value } };
}

export type MadeSheet = { documentId: string; report: ImportReport };

/**
 * "Make a Rahat sheet" from an uploaded Excel (.xlsx) or CSV file (the sheet
 * plan, pull request 7; the owner's answer to Q4 of 9 November 2026), as a
 * Word file becomes a Rahat document: its visible worksheets as tabs, with
 * their values, the formulas Rahat knows, number formats and widths
 * (lib/sheets/import.ts), saved as a new sheet in the person's own
 * Workspace with the original kept beside it. Charts and colours stay in the
 * file. The answer says what did not come across as it was, for the page.
 */
export async function makeSheetFromUpload(slug: string, input: { documentId: string }): Promise<{ ok: true; value: MadeSheet } | Failure> {
  const got = await ownUploadBytes(slug, input?.documentId, isSheetUpload, FILE_WORDS.notSheet);
  if (!got.ok) return got;
  const { actor, view, bytes } = got;

  const read = view.file.contentType === CSV_TYPE ? sheetFromCsv(bytes) : await sheetFromExcel(bytes);
  if (!read.ok) return { ok: false, error: read.problem === "too_large" ? FILE_WORDS.sheetTooLarge : FILE_WORDS.unreadable };
  const made = await createDocument(actor.supabase, { schoolId: actor.schoolId, kind: "sheet", title: view.title, body: read.sheet as Json, fileId: view.file.id });
  if (!made.ok) return failed(made.refusal);
  await ledger(actor, made.value, "document.made_from_upload", { from: view.id, sheet: true });
  refreshWorkspace();
  return { ok: true, value: { documentId: made.value, report: read.report } };
}

export type MadeDeck = { documentId: string; report: DeckImportReport };

/** How many of a PowerPoint file's pictures are made at once. */
const DECK_PICTURES_AT_ONCE = 4;

/** Takes back a presentation's picture whose record failed. A removal that fails is only logged: it leaves the bytes where they would have been anyway. */
async function forgetStoredPicture(admin: ReturnType<typeof createAdminClient>, path: string): Promise<void> {
  try {
    const gone = await admin.storage.from(WORKSPACE_BUCKET).remove([path]);
    if (gone.error) console.error("[documents] couldn't take back a presentation's unrecorded picture:", path, gone.error);
  } catch (e) {
    console.error("[documents] couldn't take back a presentation's unrecorded picture:", path, e);
  }
}

/**
 * "Make a Rahat presentation" from an uploaded PowerPoint file (.pptx) (the
 * slides plan, pull request 7; the owner's answer (a) to Q5 of 11 November
 * 2026), as a Word file becomes a Rahat document and an Excel file a sheet:
 * its slides, titles, words, pictures, tables and speaker notes come across
 * onto Rahat's layouts (lib/slides/import.ts), in the school's own look, and
 * the presentation is saved in the person's own Workspace with the original
 * kept beside it. Its design, charts and videos stay in the file.
 *
 * Each picture in the file is made a slide's picture (at most 1,920 pixels,
 * lib/slides/import-pictures.ts) and kept in the person's own folder of the
 * school's store, recorded as their upload with the fingerprint Rahat's
 * server computed, as a picture they send to a slide is (recordSlidePicture);
 * create_document() then notes it as the deck's, so whoever may open the deck
 * sees it. A picture that can't be made is counted in the answer, which says
 * what did not come across as it was, for the page.
 */
export async function makeDeckFromUpload(slug: string, input: { documentId: string }): Promise<{ ok: true; value: MadeDeck } | Failure> {
  const got = await ownUploadBytes(slug, input?.documentId, (type) => type === POWERPOINT_UPLOAD_TYPE, FILE_WORDS.notPowerPoint);
  if (!got.ok) return got;
  const { actor, userId, view, bytes } = got;

  const read = deckFromPowerPoint(bytes, "school");
  if (!read.ok) return { ok: false, error: read.problem === "empty" ? FILE_WORDS.noSlides : FILE_WORDS.unreadable };
  // Checked before any picture is kept, so a file too large for one presentation leaves nothing behind.
  if (!fitsBody(read.deck)) return { ok: false, error: FILE_WORDS.deckTooLarge };

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch (e) {
    console.error("[documents] admin client unavailable:", e);
    return { ok: false, error: words.unavailable };
  }
  const base = view.title.replace(/[\\/:*?"<>|]+/g, " ").trim() || "Presentation";
  const made = new Map<string, { file: string; iw: number; ih: number } | null>();
  // A picture that fails, however it fails, is only left out: the rest of the presentation still comes across.
  const makePicture = async (part: string, picture: Uint8Array, n: number) => {
    let stored: string | null = null;
    try {
      const file = await slidePictureFile(picture);
      if (!file) return made.set(part, null);
      const fileId = randomUUID();
      const path = uploadPath(actor.schoolId, userId, fileId, file.type);
      const sent = await admin.storage.from(WORKSPACE_BUCKET).upload(path, file.bytes, { contentType: file.type, upsert: false });
      if (sent.error) throw sent.error;
      stored = path;
      const sha256 = createHash("sha256").update(file.bytes).digest("hex");
      const name = cleanFileName(`${base} picture ${n}.${file.type === "image/png" ? "png" : "jpg"}`);
      const recorded = await recordUpload(actor.supabase, { schoolId: actor.schoolId, fileId, originalName: name, sha256 });
      if (!recorded.ok) throw new Error(`record_upload refused: ${recorded.refusal}`);
      made.set(part, { file: fileId, iw: file.width, ih: file.height });
    } catch (e) {
      console.error("[documents] couldn't keep a presentation's picture:", e);
      made.set(part, null);
      // Bytes kept with no files row would stay in the store for good, since the
      // documents clock erases only recorded uploads; so they are taken back out.
      if (stored) await forgetStoredPicture(admin, stored);
    }
  };
  for (let i = 0; i < read.pictures.length; i += DECK_PICTURES_AT_ONCE) {
    await Promise.all(read.pictures.slice(i, i + DECK_PICTURES_AT_ONCE).map((p, k) => makePicture(p.part, p.bytes, i + k + 1)));
  }

  const filled = withPictures(read.deck, read.pictures, made);
  const checked = bodyToSave(filled.deck);
  if (!checked.ok || checked.kind !== "slides") return { ok: false, error: checked.ok ? FILE_WORDS.unreadable : FILE_WORDS.deckTooLarge };
  const created = await createDocument(actor.supabase, { schoolId: actor.schoolId, kind: "slides", title: view.title, body: checked.body, fileId: view.file.id });
  if (!created.ok) return failed(created.refusal);
  await ledger(actor, created.value, "document.made_from_upload", { from: view.id, slides: true });
  refreshWorkspace();
  return { ok: true, value: { documentId: created.value, report: { ...read.report, picturesLeftOut: read.report.picturesLeftOut + filled.leftOut } } };
}
