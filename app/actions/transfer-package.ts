"use server";

/**
 * The office's two presses on a leaving child's school transfer package
 * (docs/leaving-plan.md, Part 7). The school comes from the address (#34).
 *
 * "UDISE+ done" (L8b): the office, or the admin, says they marked
 * the child "Left School with TC" in UDISE+, which clears the reminder in
 * their Waiting for you. mark_udise_released() runs as the person and
 * decides who may and whether the leaving is recorded (migration
 * 20261202120000); a second press keeps the first mark.
 *
 * "Email school" (L9, the owner's answer B (a); check 6): when the
 * family gives the new school's email address and asks for it, the office
 * emails the package there, each ready document attached as the PDF filed
 * on Issue, with its check line: the cover page and exactly what it lists
 * (lib/leaving/send-package.ts says which and in what order). The package
 * and the documents are read as the person, so the database decides who
 * may; with the secret key, once the person's own read of the package has
 * succeeded, only what the cover page lists (transfer_cover_data(), service
 * role only) and the files' bytes from the private bucket, as the documents'
 * own download does (app/api/issued/[issueId]/pdf). Nothing goes unless every
 * document's file is in hand, and the send is recorded
 * (record_transfer_package_send(), service role only) only after the email
 * went, so the office never sees a send that did not happen.
 */

import { revalidatePath } from "next/cache";
import { WORKSPACE_BUCKET } from "@/lib/documents/rules";
import { checkPageInWords } from "@/lib/documents/issue-print";
import { sendEmail, sendTrackedEmail, type EmailAttachment } from "@/lib/email/resend";
import { checkNewSchoolEmail, packageEmail, packageProblem, packageToSend, reprintsCover, SEND_WORDS, type SendIssue } from "@/lib/leaving/send-package";
import { todayInIndia } from "@/lib/attendance/register";
import { can } from "@/lib/permissions/check";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction } from "@/lib/school/staff-actor";
import { createAdminClient } from "@/lib/supabase/admin";
import { TRANSFER_WORDS, type PackageRow } from "@/lib/leaving/transfer-package";

const UDISE_ERRORS = TRANSFER_WORDS.udise.errors;

export async function markUdiseReleased(slug: string, studentId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isUuid(studentId)) return { ok: false, error: UDISE_ERRORS.notRecorded };
  const gate = await staffForAction(slug);
  if (!gate.ok) return { ok: false, error: gate.refusal === "sign_in" ? UDISE_ERRORS.signIn : gate.refusal === "try_again" ? UDISE_ERRORS.tryAgain : UDISE_ERRORS.notAllowed };
  if (!can(gate.actor, "pupils.admit")) return { ok: false, error: UDISE_ERRORS.notAllowed };
  const id = studentId.toLowerCase();
  const { error } = await gate.actor.supabase.rpc("mark_udise_released", { p_school: gate.actor.schoolId, p_student: id });
  if (error) {
    if (error.hint === "transfer_not_recorded") return { ok: false, error: UDISE_ERRORS.notRecorded };
    if (error.hint === "transfer_not_allowed" || error.code === "42501") return { ok: false, error: UDISE_ERRORS.notAllowed };
    console.error("[transfer] mark_udise_released failed:", error.code, error.message);
    return { ok: false, error: UDISE_ERRORS.tryAgain };
  }
  revalidatePath(`/${slug}/students/${id}`);
  revalidatePath(`/${slug}`);
  return { ok: true };
}

const SEND_ERRORS = SEND_WORDS.errors;

/** "Email school": the package's ready documents, by email, to the address the family gave. */
export async function sendTransferPackage(
  slug: string,
  studentId: string,
  rawEmail: string,
): Promise<{ ok: true; sent: number; recorded: boolean } | { ok: false; error: string }> {
  const address = checkNewSchoolEmail(typeof rawEmail === "string" ? rawEmail : "");
  if (!address.ok) return { ok: false, error: address.error };
  if (!isUuid(studentId)) return { ok: false, error: SEND_ERRORS.notRecorded };
  const gate = await staffForAction(slug);
  if (!gate.ok) return { ok: false, error: gate.refusal === "sign_in" ? SEND_ERRORS.signIn : gate.refusal === "try_again" ? SEND_ERRORS.tryAgain : SEND_ERRORS.notAllowed };
  if (!can(gate.actor, "pupils.admit")) return { ok: false, error: SEND_ERRORS.notAllowed };
  const { supabase, schoolId, staffId } = gate.actor;
  const id = studentId.toLowerCase();

  let attachments: EmailAttachment[];
  let ids: string[];
  let mail: ReturnType<typeof packageEmail>;
  try {
    // Asked by itself: transfer_package() also answers the child's parents, who
    // may work here without admitting this child, and only the school sends it.
    const admits = await supabase.rpc("i_admit_child", { p_student: id });
    if (admits.error) throw admits.error;
    if (admits.data !== true) return { ok: false, error: SEND_ERRORS.notAllowed };
    const pkg = await supabase.rpc("transfer_package", { p_school: schoolId, p_student: id });
    if (pkg.error) {
      if (pkg.error.hint === "transfer_not_allowed" || pkg.error.code === "42501") return { ok: false, error: SEND_ERRORS.notAllowed };
      throw pkg.error;
    }
    const rows = (pkg.data ?? []) as PackageRow[];
    if (rows.length === 0 || !rows[0]!.recorded) return { ok: false, error: SEND_ERRORS.notRecorded };

    const [issued, coverData, childIds] = await Promise.all([
      supabase
        .from("issued_documents")
        .select("id, kind, number, title, issued_at, family_visible_from, pdf_file_id")
        .eq("school_id", schoolId)
        .eq("student_id", id)
        .not("pdf_file_id", "is", null),
      createAdminClient().rpc("transfer_cover_data", { p_school: schoolId, p_student: id }),
      // When his APAAR ID or PEN last changed: a cover page printed before it prints the old one.
      supabase.rpc("child_ids", { p_student: id }),
    ]);
    if (issued.error) throw issued.error;
    if (coverData.error) throw coverData.error;
    if (childIds.error) throw childIds.error;
    const issues = (issued.data ?? []) as (SendIssue & { pdf_file_id: string })[];
    const listed = (((coverData.data as { documents?: { number?: unknown }[] } | null)?.documents ?? []) as { number?: unknown }[]).flatMap((d) =>
      typeof d.number === "string" ? [d.number] : [],
    );
    // Never less than the cover page lists, nor a cover page behind what the family was shown
    // or behind his APAAR ID and PEN: the clock reprints a cover page that is behind, but only in
    // the 60 days after the last day.
    const problem = packageProblem(rows, issues, listed, childIds.data?.[0]?.changed_at ?? null);
    if (problem === "unreadable") return { ok: false, error: SEND_ERRORS.unreadable };
    if (problem === "cover_behind") {
      return { ok: false, error: reprintsCover(rows[0]!.last_day, todayInIndia()) ? SEND_ERRORS.coverBehind : SEND_ERRORS.coverOutOfDate };
    }
    ids = packageToSend(rows, issues, listed);
    if (ids.length === 0) return { ok: false, error: SEND_ERRORS.nothingReady };
    const byId = new Map(issues.map((i) => [i.id, i] as const));
    const chosen = ids.map((x) => byId.get(x)).filter((x): x is SendIssue & { pdf_file_id: string } => x !== undefined);
    // packageProblem() found every one; kept so a send can never carry less than it names.
    if (chosen.length !== ids.length) return { ok: false, error: SEND_ERRORS.unreadable };

    const [files, child, school] = await Promise.all([
      supabase.from("files").select("id, storage_path").eq("school_id", schoolId).in("id", chosen.map((i) => i.pdf_file_id)),
      supabase.from("students").select("full_name").eq("school_id", schoolId).eq("id", id).maybeSingle(),
      supabase.from("schools").select("name").eq("id", schoolId).maybeSingle(),
    ]);
    if (files.error) throw files.error;
    if (child.error) throw child.error;
    if (school.error) throw school.error;
    const pathOf = new Map(((files.data ?? []) as { id: string; storage_path: string }[]).map((f) => [f.id, f.storage_path] as const));

    const bucket = createAdminClient().storage.from(WORKSPACE_BUCKET);
    const bytes = await Promise.all(
      chosen.map(async (i) => {
        const path = pathOf.get(i.pdf_file_id);
        if (!path) return null;
        const got = await bucket.download(path);
        if (got.error || !got.data) {
          console.error("[transfer] fetching a package document failed:", got.error);
          return null;
        }
        return new Uint8Array(await got.data.arrayBuffer());
      }),
    );
    if (bytes.some((b) => b === null || b.byteLength === 0)) return { ok: false, error: SEND_ERRORS.tryAgain };

    mail = packageEmail({
      childName: (child.data as { full_name: string } | null)?.full_name ?? "",
      schoolName: (school.data as { name: string } | null)?.name ?? "",
      lastDay: rows[0]!.last_day,
      documents: chosen,
      checkPage: checkPageInWords(),
    });
    attachments = chosen.map((_, n) => ({ filename: mail.fileNames[n]!, content: bytes[n]!, contentType: "application/pdf" }));
  } catch (error) {
    console.error("[transfer] reading the package to send failed:", error);
    return { ok: false, error: SEND_ERRORS.tryAgain };
  }

  // The new school's reply reaches the person who sent it, not Rahat.
  const { data: who } = await supabase.auth.getUser();
  const replyTo = (who.user as { email?: string | null } | null)?.email ?? null;
  const email = { to: address.email, subject: mail.subject, text: mail.text, attachments };
  const sent = replyTo ? await sendTrackedEmail({ ...email, replyTo }) : await sendEmail(email);
  if (!sent.ok) {
    if (sent.skipped) return { ok: false, error: SEND_ERRORS.noEmail };
    if (sent.error === "attachments_too_large") return { ok: false, error: SEND_ERRORS.tooLarge };
    console.error("[transfer] sending the package failed:", sent.error);
    return { ok: false, error: SEND_ERRORS.failed };
  }

  const recorded = await createAdminClient().rpc("record_transfer_package_send", {
    p_school: schoolId,
    p_student: id,
    p_to_email: address.email,
    p_issue_ids: ids,
    p_sent_by: staffId,
  });
  // The email went: say so, and say if its record did not keep, so the office does not send it twice.
  if (recorded.error) console.error("[transfer] recording a sent package failed:", recorded.error.code, recorded.error.message);
  revalidatePath(`/${slug}/students/${id}`);
  return { ok: true, sent: ids.length, recorded: !recorded.error };
}
