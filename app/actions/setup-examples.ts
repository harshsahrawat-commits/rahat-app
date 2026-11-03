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
import { bytesAreType, EXAMPLE_MAX_BYTES, EXAMPLE_TYPES, exampleProblem, examplePath, isExampleType, WORD_TYPE, type ExampleType } from "@/lib/documents/example";
import { layoutFromReading } from "@/lib/documents/example-layout";
import { readExampleCard, type ExampleInput } from "@/lib/documents/example-reader";
import { unknownFields } from "@/lib/documents/fields";
import { HPC_STAGE_INFO, isHpcStage } from "@/lib/documents/hpc";
import { readReportCardLayouts, REPORT_CARD_KIND } from "@/lib/documents/layouts";
import { readWord } from "@/lib/documents/reading/word";
import { cleanFileName, WORKSPACE_BUCKET } from "@/lib/documents/rules";
import { recordEvent } from "@/lib/events";
import { createRateLimiter } from "@/lib/rate-limit";
import type { AdminActor } from "@/lib/school/admin-action";
import type { SetupResult } from "@/lib/school/setup-result";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/database.types";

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
    const signed = await createAdminClient().storage.from(WORKSPACE_BUCKET).createSignedUploadUrl(path);
    if (signed.error || !signed.data) throw signed.error ?? new Error("no upload link");
    return { ok: true, fileId, path, token: signed.data.token };
  } catch (error) {
    console.error("[setup-examples] couldn't make the upload link:", error);
    return { ok: false, error: words.errors.uploadStart };
  }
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
  const path = examplePath(actor.schoolId, fileId, type);

  // The file, fetched with the secret key from where only this admin's link could put it.
  let bytes: Buffer;
  let storage: ReturnType<typeof createAdminClient>;
  try {
    storage = createAdminClient();
    const got = await storage.storage.from(WORKSPACE_BUCKET).download(path);
    if (got.error || !got.data) return { ok: false, error: words.errors.gone };
    bytes = Buffer.from(await got.data.arrayBuffer());
  } catch (error) {
    return failed("fetching the card", error);
  }
  if (bytes.byteLength === 0 || bytes.byteLength > EXAMPLE_MAX_BYTES) return { ok: false, error: words.errors.size };
  if (!bytesAreType(bytes, type)) return { ok: false, error: words.errors.notThatKind };

  // Recorded once. A second try with the same file (after a reading that
  // failed) meets its own record: the path names this school and a file id
  // only this admin's link was given, and that link cannot replace the bytes.
  const recorded = await storage.rpc("record_server_file", {
    p_school_id: actor.schoolId,
    p_file_id: fileId,
    p_storage_path: path,
    p_content_type: type,
    p_size_bytes: bytes.byteLength,
    p_sha256: createHash("sha256").update(bytes).digest("hex"),
    p_original_name: cleanFileName(input.name) || `card.${EXAMPLE_TYPES[type]}`,
    p_uploaded_by: userId,
  });
  if (recorded.error && recorded.error.code !== "23505") return failed("recording the card", recorded.error);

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
