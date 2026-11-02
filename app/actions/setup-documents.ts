"use server";

/**
 * School set-up › Documents (the documents' core, pull request 7): the admin
 * sets the school's letterhead, the font of its documents and the prefix of
 * its issue numbers, and uploads its logos.
 *
 * A logo is sent to the server, made ready to keep (lib/documents/logo.ts:
 * upright, at most 800 pixels, PNG or JPEG), stored with the secret key in
 * the school's logos folder of the private workspace-files bucket and
 * recorded as a file by record_server_file(), which only the service role
 * may call. Nothing in the logos folder is ever erased (the files table's
 * own rule). A logo the admin uploads and never saves stays as a file
 * nothing uses.
 *
 * Saving writes everything at once through set_document_settings(), as the
 * admin: the database refuses anyone else, a prefix or font outside its
 * rules, a logo that is not one of the school's pictures, and a new prefix
 * once anything has been issued. Before saving, this action checks both
 * logos are in the school's logos folder, where every page finds them
 * (lib/documents/look-read.ts): the board's logo sits inside the letterhead,
 * which the database does not look into.
 */

import { createHash, randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { gateAdmin } from "@/app/[school]/admin/action-gate";
import { ADMIN_COPY } from "@/app/[school]/admin/copy";
import { documentsCopy } from "@/app/[school]/admin/documents/copy";
import { recordEvent } from "@/lib/events";
import { isDocumentFont } from "@/lib/documents/fonts";
import { logoFolder, logoPictures } from "@/lib/documents/look-read";
import { checkLetterhead, letterheadJson, normalisePrefix, PREFIX_PATTERN, type LetterheadInput } from "@/lib/documents/look";
import { prepareLogo } from "@/lib/documents/logo";
import { WORKSPACE_BUCKET } from "@/lib/documents/rules";
import type { SetupResult } from "@/lib/school/setup-result";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/database.types";

const words = documentsCopy();

type Refusal = Extract<SetupResult, { ok: false }>;
export type LogoUploadResult = { ok: true; fileId: string; src: string } | Refusal;
export type DocumentLookResult = { ok: true } | Refusal;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function failed(where: string, error: unknown): Refusal {
  console.error(`[setup-documents] ${where} failed:`, error);
  return { ok: false, error: ADMIN_COPY.refusals.tryAgain };
}

/** Uploads a logo (the school's or the board's) and answers its file and a picture to show at once. */
export async function uploadDocumentLogo(slug: string, form: FormData): Promise<LogoUploadResult> {
  const gate = await gateAdmin(slug);
  if (!gate.ok) return { ok: false, error: gate.error };
  const { actor } = gate;
  const {
    data: { user },
  } = await actor.supabase.auth.getUser();
  if (!user) return { ok: false, error: ADMIN_COPY.refusals.signIn };

  const file = form.get("logo");
  if (!(file instanceof File)) return { ok: false, error: words.errors.logoUnreadable, field: "logo" };
  const prepared = await prepareLogo(new Uint8Array(await file.arrayBuffer()), file.type);
  if (!prepared.ok) {
    const error = prepared.problem === "type" ? words.errors.logoType : prepared.problem === "size" ? words.errors.logoSize : words.errors.logoUnreadable;
    return { ok: false, error, field: "logo" };
  }

  const fileId = randomUUID();
  const path = `${logoFolder(actor.schoolId)}${fileId}.${prepared.ext}`;
  const name = (file.name || "logo").replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 200) || "logo";
  try {
    const admin = createAdminClient();
    const stored = await admin.storage.from(WORKSPACE_BUCKET).upload(path, prepared.bytes, { contentType: prepared.contentType, upsert: false });
    if (stored.error) return failed("storing the logo", stored.error);
    const recorded = await admin.rpc("record_server_file", {
      p_school_id: actor.schoolId,
      p_file_id: fileId,
      p_storage_path: path,
      p_content_type: prepared.contentType,
      p_size_bytes: prepared.bytes.byteLength,
      p_sha256: createHash("sha256").update(prepared.bytes).digest("hex"),
      p_original_name: name,
      p_uploaded_by: user.id,
    });
    if (recorded.error) return failed("recording the logo", recorded.error);
  } catch (error) {
    return failed("uploading the logo", error);
  }
  return { ok: true, fileId, src: `data:${prepared.contentType};base64,${prepared.bytes.toString("base64")}` };
}

export type DocumentLookInput = LetterheadInput & { logoFileId: unknown; font: unknown; prefix: unknown };

/** Saves the school's letterhead, logo, font and number prefix together. */
export async function saveDocumentLook(slug: string, input: DocumentLookInput): Promise<DocumentLookResult> {
  const gate = await gateAdmin(slug);
  if (!gate.ok) return { ok: false, error: gate.error };
  const { actor } = gate;

  const letterhead = checkLetterhead(input);
  if (!letterhead.ok) {
    const error =
      letterhead.field === "preset"
        ? words.errors.layout
        : letterhead.field === "name"
          ? words.errors.nameTooLong
          : letterhead.field === "lines"
            ? letterhead.reason === "too_many"
              ? words.errors.tooManyLines
              : words.errors.lineTooLong
            : words.errors.logoGone;
    return { ok: false, error, field: letterhead.field };
  }
  if (!isDocumentFont(input.font)) return { ok: false, error: words.errors.font, field: "font" };
  const prefix = normalisePrefix(input.prefix);
  if (prefix && !PREFIX_PATTERN.test(prefix)) return { ok: false, error: words.errors.prefix, field: "prefix" };
  const logoFileId = input.logoFileId === null || input.logoFileId === undefined || input.logoFileId === "" ? null : input.logoFileId;
  if (logoFileId !== null && !(typeof logoFileId === "string" && UUID.test(logoFileId))) {
    return { ok: false, error: words.errors.logoGone, field: "logo" };
  }

  // Both logos must be in this school's logos folder, where pages find them
  // (look-read.ts). The database also checks the school's own logo is one of
  // its pictures; the board's logo sits inside the letterhead, which it does
  // not look into.
  const board = letterhead.value.boardLogoFileId;
  if (logoFileId || board) {
    try {
      const found = await logoPictures(actor.schoolId, [logoFileId, board].filter((id): id is string => !!id));
      if (logoFileId && !found.get(logoFileId)) return { ok: false, error: words.errors.logoGone, field: "logo" };
      if (board && !found.get(board)) return { ok: false, error: words.errors.logoGone, field: "boardLogo" };
    } catch (error) {
      return failed("checking the logos", error);
    }
  }

  const { error } = await actor.supabase.rpc("set_document_settings", {
    p_school_id: actor.schoolId,
    // No prefix yet is null; the generated types cannot say a SQL argument takes one.
    p_number_prefix: (prefix || null) as string,
    p_font: input.font,
    p_logo_file_id: logoFileId ?? undefined,
    p_letterhead: letterheadJson(letterhead.value) as Json,
  });
  if (error) {
    if (error.hint === "documents_not_admin") return { ok: false, error: ADMIN_COPY.refusals.notAdmin };
    if (error.hint === "documents_settings") {
      return /fixed once documents have been issued/.test(error.message ?? "")
        ? { ok: false, error: words.errors.prefixFixed, field: "prefix" }
        : { ok: false, error: words.errors.logoGone, field: "logo" };
    }
    return failed("saving the look", error);
  }

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "document_settings",
    entityId: actor.schoolId,
    action: "document_settings.updated",
    payload: { preset: letterhead.value.preset, font: input.font, prefix: prefix || null, logo: logoFileId !== null },
  });
  revalidatePath(`/${actor.slug}/admin`, "layout");
  revalidatePath(`/${actor.slug}/workspace`, "layout");
  return { ok: true };
}
