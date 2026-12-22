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
 *
 * The school's own slide theme's title colour is saved on its own, through
 * set_slides_heading_colour() (migration 20261112200000), as the admin: a
 * colour written #RRGGBB, or none for Rahat's navy (lib/slides/look.ts).
 *
 * So is each report-card stage's grades, from that stage's page, through
 * set_grade_bands() (migration 20261222090000, #512): a list checked as the
 * database checks it (lib/documents/grade-bands.ts), or CBSE's eight, which
 * are saved as none so the stage follows Rahat's own.
 */

import { revalidatePath } from "next/cache";
import { gateAdmin } from "@/app/[school]/admin/action-gate";
import { ADMIN_COPY } from "@/app/[school]/admin/copy";
import { documentsCopy } from "@/app/[school]/admin/documents/copy";
import { recordEvent } from "@/lib/events";
import { isDocumentFont } from "@/lib/documents/fonts";
import { checkGradeBands, isCbse } from "@/lib/documents/grade-bands";
import { isHpcStage } from "@/lib/documents/hpc";
import { logoPictures } from "@/lib/documents/look-read";
import { checkLetterhead, letterheadJson, normalisePrefix, PREFIX_PATTERN, type LetterheadInput } from "@/lib/documents/look";
import { HEADING_COLOUR } from "@/lib/slides/look";
import { prepareLogo } from "@/lib/documents/logo";
import { storeLogo } from "@/lib/documents/logo-store";
import type { SetupResult } from "@/lib/school/setup-result";
import type { Json } from "@/lib/supabase/database.types";

const words = documentsCopy();

type Refusal = Extract<SetupResult, { ok: false }>;
export type LogoUploadResult = { ok: true; fileId: string; src: string } | Refusal;
export type DocumentLookResult = { ok: true } | Refusal;
export type GradeBandsResult = { ok: true; own: boolean } | Refusal;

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

  const stored = await storeLogo({ schoolId: actor.schoolId, userId: user.id, logo: prepared, name: file.name || "logo" });
  if (!stored.ok) return failed(stored.where, stored.error);
  return { ok: true, fileId: stored.fileId, src: stored.src };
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

/** Saves the colour of titles in the school's own slide theme, or none for Rahat's navy. */
export async function saveSlidesHeadingColour(slug: string, input: { colour: unknown }): Promise<DocumentLookResult> {
  const gate = await gateAdmin(slug);
  if (!gate.ok) return { ok: false, error: gate.error };
  const { actor } = gate;
  const {
    data: { user },
  } = await actor.supabase.auth.getUser();
  if (!user) return { ok: false, error: ADMIN_COPY.refusals.signIn };

  const colour = typeof input.colour === "string" ? input.colour.toUpperCase() : input.colour;
  if (colour !== null && !(typeof colour === "string" && HEADING_COLOUR.test(colour))) {
    return { ok: false, error: words.slides.error };
  }
  const { error } = await actor.supabase.rpc("set_slides_heading_colour", {
    p_school_id: actor.schoolId,
    // None is Rahat's navy.
    p_colour: colour,
  });
  if (error) {
    if (error.hint === "documents_not_admin") return { ok: false, error: ADMIN_COPY.refusals.notAdmin };
    if (error.hint === "documents_settings") return { ok: false, error: words.slides.error };
    return failed("saving the slides' title colour", error);
  }

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "document_settings",
    entityId: actor.schoolId,
    action: "document_settings.slides_heading_colour",
    payload: { colour },
  });
  revalidatePath(`/${actor.slug}/admin`, "layout");
  revalidatePath(`/${actor.slug}/workspace`, "layout");
  return { ok: true };
}

/**
 * Saves the grades one stage's report card prints (#512): the list the admin
 * typed, highest first, or CBSE's eight for `bands: null` or a list that is
 * CBSE's, which the stage then takes from Rahat. Cards issued before keep the
 * grades they were printed with. Answers whether the stage now has the
 * school's own grades.
 */
export async function saveGradeBands(slug: string, input: { stage: unknown; bands: unknown }): Promise<GradeBandsResult> {
  const gate = await gateAdmin(slug);
  if (!gate.ok) return { ok: false, error: gate.error };
  const { actor } = gate;
  const {
    data: { user },
  } = await actor.supabase.auth.getUser();
  if (!user) return { ok: false, error: ADMIN_COPY.refusals.signIn };

  const g = words.cards.grades.errors;
  if (!isHpcStage(input?.stage)) return { ok: false, error: g.stage };
  let bands = null;
  if (input.bands !== null) {
    const checked = checkGradeBands(input.bands);
    if (!checked.ok) return { ok: false, error: g.problem(checked.problem, checked.row) };
    bands = isCbse(checked.bands) ? null : checked.bands;
  }
  const { error } = await actor.supabase.rpc("set_grade_bands", {
    p_school_id: actor.schoolId,
    p_stage: input.stage,
    p_bands: bands as Json,
  });
  if (error) {
    if (error.hint === "documents_not_admin") return { ok: false, error: ADMIN_COPY.refusals.notAdmin };
    if (error.hint === "documents_grades") return { ok: false, error: g.refused };
    return failed("saving a stage's grades", error);
  }

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "document_settings",
    entityId: actor.schoolId,
    action: "document_settings.grade_bands",
    payload: { stage: input.stage, bands },
  });
  revalidatePath(`/${actor.slug}/admin`, "layout");
  return { ok: true, own: bands !== null };
}

/**
 * Stops using a presentation as the school's slide template (the slides plan,
 * pull request 7), from School set-up › Documents › Presentations, whoever
 * made it: set_school_slides_template() with nothing (migration
 * 20261112200000). Only while the template is still the presentation the
 * page named, so a newer choice of the principal's is not undone from an
 * older page; the admin is told to reload instead. The presentation itself is
 * left as it is.
 */
export async function clearSchoolSlidesTemplate(slug: string, documentId: string): Promise<DocumentLookResult> {
  const gate = await gateAdmin(slug);
  if (!gate.ok) return { ok: false, error: gate.error };
  const { actor } = gate;
  const {
    data: { user },
  } = await actor.supabase.auth.getUser();
  if (!user) return { ok: false, error: ADMIN_COPY.refusals.signIn };

  const now = await actor.supabase.from("document_settings").select("slides_template_id").eq("school_id", actor.schoolId).maybeSingle();
  if (now.error) return failed("reading the slide template", now.error);
  if (typeof documentId !== "string" || now.data?.slides_template_id !== documentId) return { ok: false, error: words.slides.templateChanged };

  const { error } = await actor.supabase.rpc("set_school_slides_template", { p_school_id: actor.schoolId, p_document: null });
  if (error) {
    if (error.hint === "documents_not_admin") return { ok: false, error: ADMIN_COPY.refusals.notAdmin };
    return failed("clearing the slide template", error);
  }

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "document_settings",
    entityId: actor.schoolId,
    action: "document_settings.slides_template_cleared",
    payload: { document_id: documentId },
  });
  revalidatePath(`/${actor.slug}/admin`, "layout");
  revalidatePath(`/${actor.slug}/workspace`, "layout");
  return { ok: true };
}
