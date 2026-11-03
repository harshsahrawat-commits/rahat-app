"use server";

/**
 * School set-up › Documents › The school's documents ("Show Rahat your
 * document", after pull request 9): the admin changes one of the school's
 * other documents and puts it in use, as a stage's report card is changed
 * (app/actions/setup-layouts.ts). A document is a kind and a name; each of
 * its versions is a row in document_layouts, written only through the
 * database's own functions, as the admin: save_layout_draft() makes a draft
 * (naming the version in use it changes) and activate_layout() puts a
 * version in use and retires the one before. Saving the page as the admin
 * types is saveReportCardDraft(), which saves any draft. The database
 * refuses anyone but the school's admin.
 *
 *  - startSchoolDocumentChanges: opens the document's draft, making one from
 *    the version in use when there is none. Answers the draft to open.
 *  - activateSchoolDocument: puts a draft in use, or an earlier version again.
 *
 * A document has no Rahat-made version to start again from, unlike a report
 * card: it was the school's own from the first reading.
 */

import { revalidatePath } from "next/cache";
import { gateAdmin } from "@/app/[school]/admin/action-gate";
import { ADMIN_COPY } from "@/app/[school]/admin/copy";
import { documentsCopy } from "@/app/[school]/admin/documents/copy";
import { readDocumentLayout, readSchoolDocuments } from "@/lib/documents/layouts";
import { recordEvent } from "@/lib/events";
import type { AdminActor } from "@/lib/school/admin-action";
import type { SetupResult } from "@/lib/school/setup-result";
import type { Json } from "@/lib/supabase/database.types";

const words = documentsCopy().schoolDocuments.editor;

type Refusal = Extract<SetupResult, { ok: false }>;
export type SchoolDocumentResult = { ok: true; layoutId: string } | Refusal;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type DbError = { code?: string; hint?: string; message?: string };

function failed(where: string, error: unknown): Refusal {
  console.error(`[setup-school-documents] ${where} failed:`, error);
  return { ok: false, error: ADMIN_COPY.refusals.tryAgain };
}

/** The database's refusals, in words; anything else is logged and becomes "try again". */
function refusal(where: string, error: DbError, onLayout: string): Refusal {
  if (error.hint === "documents_not_admin") return { ok: false, error: ADMIN_COPY.refusals.notAdmin };
  if (error.hint === "documents_layout") return { ok: false, error: onLayout };
  return failed(where, error);
}

/** The admin, signed in, of the school this page belongs to. */
async function admin(slug: string): Promise<{ ok: true; actor: AdminActor } | Refusal> {
  const gate = await gateAdmin(slug);
  if (!gate.ok) return { ok: false, error: gate.error };
  const {
    data: { user },
  } = await gate.actor.supabase.auth.getUser();
  if (!user) return { ok: false, error: ADMIN_COPY.refusals.signIn };
  return { ok: true, actor: gate.actor };
}

async function ledger(actor: AdminActor, layoutId: string, action: string, payload: Json) {
  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "document_layout",
    entityId: layoutId,
    action,
    payload,
  });
}

/**
 * Make changes: the document's draft, or a new one made from the version in
 * use (else from the version shown, when none is in use). Answers the draft.
 */
export async function startSchoolDocumentChanges(slug: string, input: { layoutId: string }): Promise<SchoolDocumentResult> {
  if (!UUID.test(String(input?.layoutId ?? ""))) return { ok: false, error: words.errors.gone };
  const a = await admin(slug);
  if (!a.ok) return a;
  const { actor } = a;
  let shown;
  let docs;
  try {
    shown = await readDocumentLayout(actor.supabase, actor.schoolId, input.layoutId.toLowerCase());
    docs = shown ? await readSchoolDocuments(actor.supabase, actor.schoolId) : [];
  } catch (error) {
    return failed("reading the document", error);
  }
  if (!shown) return { ok: false, error: words.errors.gone };
  const mine = docs.find((d) => d.kind === shown.kind && d.name === shown.name);
  if (mine?.draft) return { ok: true, layoutId: mine.draft.id };

  let base = shown;
  if (mine?.active && mine.active.id !== shown.id) {
    let inUse;
    try {
      inUse = await readDocumentLayout(actor.supabase, actor.schoolId, mine.active.id);
    } catch (error) {
      return failed("reading the document in use", error);
    }
    if (!inUse) return { ok: false, error: words.errors.gone };
    base = inUse;
  }
  const saved = await actor.supabase.rpc("save_layout_draft", {
    p_school_id: actor.schoolId,
    p_kind: base.kind,
    p_name: base.name,
    p_body: base.body,
    p_source: base.source,
    // The generated types take no null here; the function's default is null.
    p_example_file_id: base.exampleFileId ?? undefined,
    p_replaces: mine?.active?.id ?? undefined,
  });
  if (saved.error) return refusal("save_layout_draft", saved.error, words.errors.body);
  const layoutId = saved.data as string;
  await ledger(actor, layoutId, "document_layout.drafted", { kind: base.kind, name: base.name, from: mine?.active ? "in_use" : "version" });
  revalidatePath(`/${actor.slug}/admin`, "layout");
  return { ok: true, layoutId };
}

/** Puts a draft of one of the school's documents in use, or an earlier version again; the version in use before is kept. */
export async function activateSchoolDocument(slug: string, input: { layoutId: string }): Promise<SchoolDocumentResult> {
  if (!UUID.test(String(input?.layoutId ?? ""))) return { ok: false, error: words.errors.gone };
  const a = await admin(slug);
  if (!a.ok) return a;
  let opened;
  try {
    opened = await readDocumentLayout(a.actor.supabase, a.actor.schoolId, input.layoutId.toLowerCase());
  } catch (error) {
    return failed("reading the document", error);
  }
  if (!opened) return { ok: false, error: words.errors.gone };
  const activated = await a.actor.supabase.rpc("activate_layout", { p_layout: opened.id });
  if (activated.error) return refusal("activate_layout", activated.error, words.errors.unplaced);
  await ledger(a.actor, opened.id, "document_layout.activated", { kind: opened.kind, name: opened.name, again: opened.status === "retired" });
  revalidatePath(`/${a.actor.slug}/admin`, "layout");
  return { ok: true, layoutId: opened.id };
}
