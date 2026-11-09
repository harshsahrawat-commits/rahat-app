"use server";

/**
 * School set-up › Documents › Report cards (the documents' core, pull
 * request 7, part 2): the admin chooses the layout each stage's report cards
 * are made from, as Rahat's Holistic Progress Card (lib/documents/hpc.ts) or
 * with their own changes, and can use an earlier version again.
 *
 * Every version is a row in document_layouts (decision 7), written only
 * through the database's own functions, as the admin: save_layout_draft()
 * makes a draft (naming the version in use it changes), change_layout_draft()
 * saves changes to a draft and refuses any other version, and
 * activate_layout() puts a version in use and retires the one before. The
 * database refuses anyone but the school's admin. This file adds what the
 * database does not look into: that a page is Rahat's own JSON by the
 * editor's schema, and that every record it names is one Rahat knows
 * (lib/documents/fields.ts).
 *
 * Rahat's change to a draft from the bar (lib/agent/changes/layouts-run.ts)
 * goes through these same actions, under the admin's own sign-in, and the
 * page reads the draft again after it with readLayoutDraft().
 */

import { revalidatePath } from "next/cache";
import { gateAdmin } from "@/app/[school]/admin/action-gate";
import { ADMIN_COPY } from "@/app/[school]/admin/copy";
import { documentsCopy } from "@/app/[school]/admin/documents/copy";
import { checkDocumentBody } from "@/lib/documents/editor/schema";
import { readUnplaced, type Unplaced } from "@/lib/documents/example-layout";
import { unknownFields } from "@/lib/documents/fields";
import { HPC_STAGE_INFO, hpcLayoutBody, isHpcStage, type HpcStage } from "@/lib/documents/hpc";
import { readLayout, readReportCardLayouts, REPORT_CARD_KIND } from "@/lib/documents/layouts";
import { isDocumentBody } from "@/lib/documents/rules";
import { recordEvent } from "@/lib/events";
import type { AdminActor } from "@/lib/school/admin-action";
import type { SetupResult } from "@/lib/school/setup-result";
import type { Json } from "@/lib/supabase/database.types";

const words = documentsCopy().cards;

type Refusal = Extract<SetupResult, { ok: false }>;
export type LayoutResult = { ok: true; layoutId: string } | Refusal;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type DbError = { code?: string; hint?: string; message?: string };

function failed(where: string, error: unknown): Refusal {
  console.error(`[setup-layouts] ${where} failed:`, error);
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

/** A page the admin's editor sent, kept only as the editor's schema writes it, naming only Rahat's records. */
function pageToSave(body: unknown): { ok: true; body: Json } | Refusal {
  if (!isDocumentBody(body)) return { ok: false, error: words.errors.body };
  const checked = checkDocumentBody(body);
  if (!checked.ok) return { ok: false, error: words.errors.body };
  if (unknownFields(checked.body).length > 0) return { ok: false, error: words.errors.unknownRecord };
  return { ok: true, body: checked.body as Json };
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

function refresh(slug: string) {
  revalidatePath(`/${slug}/admin`, "layout");
}

/** Saves a new draft of a stage's card, changing the version in use, or Rahat's card when none is. */
async function newDraft(actor: AdminActor, stage: HpcStage, from: "in_use" | "rahat"): Promise<LayoutResult> {
  const name = HPC_STAGE_INFO[stage].name;
  let stages;
  try {
    stages = await readReportCardLayouts(actor.supabase, actor.schoolId);
  } catch (error) {
    return failed("reading the layouts", error);
  }
  const active = stages.find((s) => s.stage === stage)?.active ?? null;
  let base: { body: Json; source: string; exampleFileId: string | null } = { body: hpcLayoutBody(stage) as Json, source: "cbse_hpc", exampleFileId: null };
  if (from === "in_use" && active) {
    let opened;
    try {
      opened = await readLayout(actor.supabase, actor.schoolId, active.id);
    } catch (error) {
      return failed("reading the layout in use", error);
    }
    if (!opened) return { ok: false, error: words.errors.gone };
    base = { body: opened.body, source: opened.source, exampleFileId: opened.exampleFileId };
  }
  const saved = await actor.supabase.rpc("save_layout_draft", {
    p_school_id: actor.schoolId,
    p_kind: REPORT_CARD_KIND,
    p_name: name,
    p_body: base.body,
    p_source: base.source,
    // The generated types take no null here; the function's default is null.
    p_example_file_id: base.exampleFileId ?? undefined,
    p_replaces: active?.id ?? undefined,
  });
  if (saved.error) return refusal("save_layout_draft", saved.error, words.errors.body);
  const layoutId = saved.data as string;
  await ledger(actor, layoutId, "document_layout.drafted", { stage, from: from === "in_use" && active ? "in_use" : "rahat" });
  return { ok: true, layoutId };
}

/**
 * Make changes: opens the stage's draft, making one from the version in use
 * (or Rahat's card) when there is none. Answers the draft to open.
 */
export async function startReportCardChanges(slug: string, input: { stage: string }): Promise<LayoutResult> {
  if (!isHpcStage(input?.stage)) return { ok: false, error: words.errors.gone };
  const a = await admin(slug);
  if (!a.ok) return a;
  let stages;
  try {
    stages = await readReportCardLayouts(a.actor.supabase, a.actor.schoolId);
  } catch (error) {
    return failed("reading the layouts", error);
  }
  const draft = stages.find((s) => s.stage === input.stage)?.draft;
  if (draft) return { ok: true, layoutId: draft.id };
  const made = await newDraft(a.actor, input.stage, "in_use");
  if (made.ok) refresh(slug);
  return made;
}

/** Use this card: Rahat's card for the stage, put in use as it is. */
export async function chooseRahatsReportCard(slug: string, input: { stage: string }): Promise<LayoutResult> {
  if (!isHpcStage(input?.stage)) return { ok: false, error: words.errors.gone };
  const a = await admin(slug);
  if (!a.ok) return a;
  const made = await newDraft(a.actor, input.stage, "rahat");
  if (!made.ok) return made;
  const activated = await a.actor.supabase.rpc("activate_layout", { p_layout: made.layoutId });
  if (activated.error) return refusal("activate_layout", activated.error, words.errors.unplaced);
  await ledger(a.actor, made.layoutId, "document_layout.activated", { stage: input.stage });
  refresh(slug);
  return made;
}

/**
 * Saves the admin's changes to a draft, as they type: a stage's report card,
 * or one of the school's other documents ("Show Rahat your document"), whose
 * page saves the same way. A draft rebuilt from
 * the school's own card keeps what Rahat could not place
 * (document_layouts.unplaced, pull request 8): change_layout_draft() writes
 * the list it is given, so each save passes the draft's list back, less the
 * places the admin has settled since. `keep` names the places still to
 * settle; a save without it keeps them all. A list can only shrink here.
 */
export async function saveReportCardDraft(slug: string, input: { layoutId: string; body: unknown; keep?: unknown }): Promise<LayoutResult> {
  if (!UUID.test(String(input?.layoutId ?? ""))) return { ok: false, error: words.errors.gone };
  const page = pageToSave(input.body);
  if (!page.ok) return page;
  const keep = Array.isArray(input.keep) ? new Set(input.keep.filter((k): k is string => typeof k === "string")) : null;
  const a = await admin(slug);
  if (!a.ok) return a;
  const stored = await a.actor.supabase
    .from("document_layouts")
    .select("unplaced")
    .eq("id", input.layoutId)
    .eq("school_id", a.actor.schoolId)
    .maybeSingle();
  if (stored.error) return failed("reading the draft's places", stored.error);
  if (!stored.data) return { ok: false, error: words.errors.gone };
  const unplaced = readUnplaced(stored.data.unplaced).filter((u) => !keep || keep.has(u.id));
  const changed = await a.actor.supabase.rpc("change_layout_draft", {
    p_layout: input.layoutId,
    p_body: page.body,
    p_unplaced: unplaced as unknown as Json,
  });
  if (changed.error) return refusal("change_layout_draft", changed.error, words.errors.notDraft);
  return { ok: true, layoutId: input.layoutId };
}

/**
 * Start again from Rahat's card: the draft's page replaced by Rahat's card
 * for its stage. Anything still to place from the school's own card goes
 * with the page it was on (change_layout_draft() is given no list).
 */
export async function putRahatsCardBack(slug: string, input: { layoutId: string }): Promise<LayoutResult> {
  if (!UUID.test(String(input?.layoutId ?? ""))) return { ok: false, error: words.errors.gone };
  const a = await admin(slug);
  if (!a.ok) return a;
  let opened;
  try {
    opened = await readLayout(a.actor.supabase, a.actor.schoolId, input.layoutId);
  } catch (error) {
    return failed("reading the draft", error);
  }
  if (!opened) return { ok: false, error: words.errors.gone };
  if (opened.status !== "draft") return { ok: false, error: words.errors.notDraft };
  const changed = await a.actor.supabase.rpc("change_layout_draft", { p_layout: opened.id, p_body: hpcLayoutBody(opened.stage) as Json });
  if (changed.error) return refusal("change_layout_draft", changed.error, words.errors.notDraft);
  refresh(slug);
  return { ok: true, layoutId: opened.id };
}

/** Puts a draft in use, or an earlier version again; the version in use before is kept. */
export async function activateReportCard(slug: string, input: { layoutId: string }): Promise<LayoutResult> {
  if (!UUID.test(String(input?.layoutId ?? ""))) return { ok: false, error: words.errors.gone };
  const a = await admin(slug);
  if (!a.ok) return a;
  let opened;
  try {
    opened = await readLayout(a.actor.supabase, a.actor.schoolId, input.layoutId);
  } catch (error) {
    return failed("reading the layout", error);
  }
  if (!opened) return { ok: false, error: words.errors.gone };
  const activated = await a.actor.supabase.rpc("activate_layout", { p_layout: opened.id });
  if (activated.error) return refusal("activate_layout", activated.error, words.errors.unplaced);
  await ledger(a.actor, opened.id, "document_layout.activated", { stage: opened.stage, again: opened.status === "retired" });
  refresh(slug);
  return { ok: true, layoutId: opened.id };
}

export type DraftNow = { ok: true; body: Json; unplaced: Unplaced[] } | Refusal;

/**
 * A draft's page as it is saved now, for the admin's page to show after
 * Rahat changed it from the bar (lib/agent/changes/layouts-run.ts): a stage's
 * report card, or one of the school's other documents. Only a draft; the
 * database shows every version to the school's admin alone.
 */
export async function readLayoutDraft(slug: string, input: { layoutId: string }): Promise<DraftNow> {
  if (!UUID.test(String(input?.layoutId ?? ""))) return { ok: false, error: words.errors.gone };
  const a = await admin(slug);
  if (!a.ok) return a;
  const row = await a.actor.supabase
    .from("document_layouts")
    .select("status, body, unplaced")
    .eq("id", input.layoutId)
    .eq("school_id", a.actor.schoolId)
    .maybeSingle();
  if (row.error) return failed("reading the draft", row.error);
  if (!row.data) return { ok: false, error: words.errors.gone };
  if (row.data.status !== "draft") return { ok: false, error: words.errors.notDraft };
  return { ok: true, body: row.data.body, unplaced: readUnplaced(row.data.unplaced) };
}
