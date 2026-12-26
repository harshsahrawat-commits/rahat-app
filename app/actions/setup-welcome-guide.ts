"use server";

/**
 * School set-up: the school's welcome guide (docs/admissions.md, step 10).
 * The admin writes four parts of plain text and uploads each Class's book
 * list as the school's own file (lib/school/welcome-guide-rules.ts).
 *
 *  - saveWelcomeGuide: the four parts, written as the admin (row-level
 *    security admits only the admin; the database stamps who saved it).
 *  - bookListUploadLinks: one-time upload links into the private bucket
 *    school-guides, made with the secret key only after the admin's own read
 *    has found the Class; the browser sends the files straight to storage, so
 *    a 10 MB PDF never passes through Rahat's server.
 *  - recordBookList: records the pages that arrived (record_book_list, which
 *    checks the admin again and each file's type and size).
 *
 * The school comes from the address (#34).
 */

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { gateAdmin } from "@/app/[school]/admin/action-gate";
import { welcomeGuideCopy } from "@/app/[school]/admin/guide/copy";
import { recordEvent } from "@/lib/events";
import { isUuid } from "@/lib/school/sessions";
import type { SetupResult } from "@/lib/school/setup-result";
import { GUIDE_BUCKET, GUIDE_PARTS, PART_LIMIT, bookListPath, pagesProblem, type FILE_TYPES, type GuideText } from "@/lib/school/welcome-guide-rules";
import { createAdminClient } from "@/lib/supabase/admin";
import { DEFAULT_TERMS } from "@/lib/terms";
import { arrivedFolder } from "@/lib/documents/arrived-file";
import { DOCUMENTS_WORDS } from "@/lib/documents/words";
import { arrivingPath } from "@/lib/documents/rules";

const copy = welcomeGuideCopy(DEFAULT_TERMS);
const words = copy.errors;

export async function saveWelcomeGuide(slug: string, input: GuideText): Promise<SetupResult> {
  const parts = {} as GuideText;
  for (const part of GUIDE_PARTS) {
    const text = String(input?.[part] ?? "")
      .replace(/\r\n?/g, "\n")
      .trim();
    if (text.length > PART_LIMIT) return { ok: false, error: words.tooLong(copy.parts[part].label, PART_LIMIT) };
    parts[part] = text;
  }
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;
  const { error } = await actor.supabase.from("school_welcome_guides").upsert({ school_id: actor.schoolId, ...parts }, { onConflict: "school_id" });
  if (error) {
    if (error.code === "42501") return { ok: false, error: words.notAllowed };
    console.error("[welcome-guide] save failed:", error);
    return { ok: false, error: words.couldntSave };
  }
  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "school",
    entityId: actor.schoolId,
    action: "welcome_guide.saved",
    // Which parts are written, never the words.
    payload: { written: GUIDE_PARTS.filter((p) => parts[p]) },
  });
  revalidatePath("/[school]", "layout");
  return { ok: true };
}

export type UploadLinksResult =
  | { ok: true; listId: string; links: { n: number; path: string; token: string }[] }
  | { ok: false; error: string };

export async function bookListUploadLinks(
  slug: string,
  input: { classLevelId: string; files: { type: string; size: number }[] },
): Promise<UploadLinksResult> {
  if (!isUuid(input?.classLevelId)) return { ok: false, error: words.classGone };
  const files = (Array.isArray(input?.files) ? input.files : []).map((f) => ({ type: String(f?.type ?? ""), size: Number(f?.size ?? 0) }));
  const problem = pagesProblem(files);
  if (problem) return { ok: false, error: words[problem] };
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  // The Class, read as the admin: one of this school's.
  const klass = await actor.supabase.from("class_levels").select("id").eq("id", input.classLevelId).eq("school_id", actor.schoolId).maybeSingle();
  if (klass.error) return { ok: false, error: words.tryAgain };
  if (!klass.data) return { ok: false, error: words.classGone };

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch (e) {
    console.error("[welcome-guide] admin client unavailable:", e);
    return { ok: false, error: words.unavailable };
  }
  const listId = randomUUID();
  try {
    const links = await Promise.all(
      files.map(async (f, i) => {
        const path = bookListPath(actor.schoolId, input.classLevelId, listId, i + 1, f.type as keyof typeof FILE_TYPES);
        const signed = await admin.storage.from(GUIDE_BUCKET).createSignedUploadUrl(arrivingPath(path));
        if (signed.error || !signed.data) throw signed.error ?? new Error("no upload link");
        return { n: i + 1, path: arrivingPath(path), token: signed.data.token };
      }),
    );
    return { ok: true, listId, links };
  } catch (e) {
    console.error("[welcome-guide] couldn't make upload links:", e);
    return { ok: false, error: words.uploadStart };
  }
}

export async function recordBookList(slug: string, input: { classLevelId: string; listId: string }): Promise<SetupResult> {
  if (!isUuid(input?.classLevelId) || !isUuid(input?.listId)) return { ok: false, error: words.classGone };
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;
  const clean = await arrivedFolder(GUIDE_BUCKET, `${actor.schoolId}/book-lists/${input.classLevelId}`, `${input.listId}-`);
  if (!clean.ok) return { ok: false, error: clean.why === "notThat" ? DOCUMENTS_WORDS.photoUnreadable : words.couldntSave };
  const { error } = await actor.supabase.rpc("record_book_list", {
    p_school_id: actor.schoolId,
    p_class_level_id: input.classLevelId,
    p_list_id: input.listId,
  });
  if (error) {
    if (error.hint === "book_list_empty") return { ok: false, error: words.nothingArrived };
    if (error.hint === "class_unknown") return { ok: false, error: words.classGone };
    if (error.hint === "book_list_not_allowed" || error.code === "42501") return { ok: false, error: words.notAllowed };
    console.error("[welcome-guide] record_book_list failed:", error);
    return { ok: false, error: words.couldntSave };
  }
  revalidatePath("/[school]", "layout");
  return { ok: true };
}
