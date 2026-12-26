/**
 * A family signs a form the school sent them, on the server (the signing
 * tail's S4; docs/documents.md, section 4, "Signing" and "A form families
 * sign"). A notice to parents with a deadline carries an issued form and
 * "Each family signs this", once or twice (send_notice_carrying(), migration
 * 20261111060000). For each child it reached, a confirmed parent:
 *   1. asks for a code: their family's signed copy is started
 *      (start_signed_copy(), as the parent), Rahat makes six digits, keeps only
 *      their hash for that copy's next signature (signing_code_make(), the
 *      secret key, one code a minute and five an hour) and emails them to the
 *      address the parent signs in with;
 *   2. signs: chooses "I give consent" or "I do not give consent" (an answer,
 *      never a decline), types their name and the code; Rahat checks the code
 *      (signing_code_check()), prints their stamp (their signature photo, or
 *      their typed name, with their answer and the time in India) in its slot
 *      on a signatures page added once after the form, appends it to the
 *      newest bytes as an incremental update, keeps the new file and records
 *      the signature with the exact words, IP address and device
 *      (record_signature());
 *   3. once the one or two signatures are in, the certificate of completion
 *      is appended and the copy is finished (complete_signed_copy()), which
 *      marks the family done on the notice once anything else it asks is in.
 *
 * An issued PDF never changes (decision 9): the first signature starts from
 * the issued form's bytes, so the family's copy begins with them byte for
 * byte and has its own fingerprint, which the check page lists beside the
 * original. A two-signature form is signed twice from the family's one
 * account, and its certificate says Rahat cannot prove two hands (decision
 * 17).
 *
 * Everything about the family is read with the parent's own client
 * (family_notice_items(), parent_notices(), parent_children_display()); the
 * secret key does only what the database keeps for Rahat's server. A parent
 * reads no school's document settings, so the stamp and the certificate print
 * in Rahat's default document font; the form above them keeps the school's.
 *
 * Server only.
 */

import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { familyEmailFor } from "@/lib/parent/contact-email";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Database } from "@/lib/supabase/database.types";
import { readData } from "@/lib/supabase/read-guard";
import { sendSigningCode } from "@/lib/email/signing-code";
import { DEFAULT_DOCUMENT_FONT } from "../fonts";
import { fileServerPdf, issuedFileName, signingPath } from "../issuing";
import { cleanText } from "../rules";
import { FAMILY_SIGNING_WORDS, SIGNING_WORDS, signedAtInWords, TYPED_NAME_MAX } from "../words";
import { hashSigningCode, makeSigningCode, normalizeSigningCode } from "./codes";
import { familyCarries, signState, type FamilySignState } from "./family-items";
import { certificateHtml, signaturesPageHtml, stampHtml, type CertificateRow } from "./pages";
import { appendPages, appendStamp, signaturesPageOf } from "./pdf";
import { CODE_OUTCOMES, download, print, signatureImage } from "./signing";

type Db = SupabaseClient<Database>;

const e = SIGNING_WORDS.errors;
const f = FAMILY_SIGNING_WORDS;

export type FamilyAnswer = "consent" | "no_consent";

/** A family's signing of one form, for one child, as the parent may see it. */
export type FamilySigning = {
  noticeId: string;
  schoolId: string;
  studentId: string;
  childName: string;
  /** The child's Class and Section, as the family's pages name it. */
  place: string | null;
  schoolName: string;
  sentBy: string | null;
  sentAt: string | null;
  number: string;
  title: string;
  issuePath: string;
  needed: 1 | 2;
  done: number;
  copyId: string | null;
  copyPath: string | null;
  state: FamilySignState;
};

export type FamilyOutcome = { ok: true } | { ok: false; error: string };

/** Whether a value is one of the two answers a family gives. */
export const isFamilyAnswer = (v: unknown): v is FamilyAnswer => v === "consent" || v === "no_consent";

/**
 * The form a notice asks the parent's family to sign for one child; null when
 * it asks no signature of this family for that child. Throws when a read fails.
 */
export async function readFamilySigning(db: Db, noticeId: string, studentId: string): Promise<FamilySigning | null> {
  const [items, notices, display, child] = await Promise.all([
    db.rpc("family_notice_items"),
    db.rpc("parent_notices"),
    db.rpc("parent_children_display"),
    db.from("students").select("full_name").eq("id", studentId).maybeSingle(),
  ]);
  const rows = readData(items) ?? [];
  const row = rows.find((r) => r.notice_id.toLowerCase() === noticeId.toLowerCase() && r.student_id === studentId);
  const carry = row ? familyCarries([row], row.notice_id)[0] : undefined;
  const sent = row ? (readData(notices) ?? []).find((n) => n.notice_id === row.notice_id && n.student_id === studentId) : undefined;
  // A notice its sender closed after its deadline takes no more signatures, as a withdrawn one, but a
  // family whose signatures were all in still gets its copy finished (should-have a46).
  const state = carry ? signState(carry, row!.withdrawn, Boolean(sent?.closed_at)) : null;
  if (!row || !carry?.sign || !state || !row.issue_number || !row.issue_title || !row.issue_path) return null;
  const shown = (readData(display) ?? []).find((d) => d.student_id === studentId);
  return {
    noticeId: row.notice_id,
    schoolId: row.school_id,
    studentId,
    childName: readData(child)?.full_name ?? "",
    place: shown?.class_label ?? null,
    schoolName: shown?.school_name ?? "",
    sentBy: sent?.sender_name ?? null,
    sentAt: sent?.sent_at ?? null,
    number: row.issue_number,
    title: row.issue_title,
    issuePath: row.issue_path,
    needed: carry.sign.needed,
    done: carry.sign.done,
    copyId: carry.sign.copyId,
    copyPath: row.copy_path,
    state,
  };
}

/** Reads the family's signing, saying in words why there is nothing to do when there isn't. */
async function openFor(db: Db, noticeId: string, studentId: string, couldntReach: string, want: FamilySignState) {
  let view: FamilySigning | null;
  try {
    view = await readFamilySigning(db, noticeId, studentId);
  } catch (error) {
    console.error("[documents/signing/family] reading the family's form failed:", error);
    return { ok: false as const, error: couldntReach };
  }
  if (!view) return { ok: false as const, error: f.errors.notHere };
  if (view.state !== want) {
    if (want === "finishing" && view.state === "open") return { ok: false as const, error: f.errors.notReady };
    return { ok: false as const, error: f.errors.notOpen };
  }
  return { ok: true as const, view };
}

/** The name the parent gave the school, for the code's email; empty when the school has none. */
async function parentName(db: Db, userId: string, schoolId: string): Promise<string> {
  const rows = readData(await db.from("guardians").select("full_name").eq("user_id", userId).eq("school_id", schoolId).limit(5)) ?? [];
  return rows.map((g) => g.full_name?.trim()).find((n) => n) ?? "";
}

/**
 * Step 1: a fresh code emailed to the parent for their family's next
 * signature on the form. Their family's signed copy is started first, so the
 * code is tied to it. It goes to the family's contact email when they set
 * one, else to the email they sign in with (the families plan, reading 5;
 * 20261222175000); the answer says which, so the page can.
 */
export async function requestFamilyCode(
  db: Db,
  input: { noticeId: string; studentId: string; userId: string; email: string | null },
  couldntReach: string,
): Promise<{ ok: true; email: string } | { ok: false; error: string }> {
  const open = await openFor(db, input.noticeId, input.studentId, couldntReach, "open");
  if (!open.ok) return open;
  const { view } = open;
  const to = await familyEmailFor(input.userId, view.schoolId, input.email);
  if (!to) return { ok: false, error: e.codeNotSent };

  let copyId = view.copyId;
  if (!copyId) {
    const started = await db.rpc("start_signed_copy", { p_notice: view.noticeId, p_student: view.studentId });
    if (started.error || typeof started.data !== "string") {
      if (started.error?.hint === "signing_not_family" || started.error?.code === "42501") return { ok: false, error: f.errors.notHere };
      if (started.error?.hint === "signing_copy") return { ok: false, error: f.errors.notOpen };
      console.error("[documents/signing/family] starting the signed copy failed:", started.error);
      return { ok: false, error: couldntReach };
    }
    copyId = started.data;
  }

  const { id, code } = makeSigningCode();
  const made = await createAdminClient().rpc("signing_code_make", {
    p_code_id: id,
    p_user: input.userId,
    p_signer: null,
    p_copy: copyId,
    p_code_hash: hashSigningCode(id, code),
  });
  if (made.error) {
    if (made.error.hint === "signing_code") return { ok: false, error: e.codeTooSoon };
    if (made.error.hint === "signing_not_family") return { ok: false, error: f.errors.notHere };
    if (made.error.hint === "signing_copy") return { ok: false, error: f.errors.notOpen };
    console.error("[documents/signing/family] keeping a code failed:", made.error);
    return { ok: false, error: couldntReach };
  }
  let name = "";
  try {
    name = await parentName(db, input.userId, view.schoolId);
  } catch (error) {
    // The email still goes, greeting them without a name.
    console.error("[documents/signing/family] reading the parent's name failed:", error);
  }
  const sent = await sendSigningCode({ to, name, code, number: view.number, title: view.title, school: view.schoolName });
  if (!sent.ok) return { ok: false, error: e.codeNotSent };
  return { ok: true, email: to };
}

/** The name a family's signed copy downloads under: the form's number and title, then the child. */
export const signedCopyFileName = (number: string, title: string, child: string) => issuedFileName(number, `${title} (${child})`);

/**
 * Step 2: one signature on the family's copy. The answer, the typed name and
 * the code are checked first; a wrong code spends one of its five tries and
 * nothing else happens. Then the stamp is appended and the signature
 * recorded; when it is the last one the form asks for, the copy is finished.
 */
export async function signFamilyCopy(
  db: Db,
  input: {
    noticeId: string;
    studentId: string;
    userId: string;
    code: unknown;
    typedName: unknown;
    answer: unknown;
    /** Place their signature photo, when they keep one; otherwise the typed name stands in. */
    useImage: boolean;
    ip: string | null;
    device: string | null;
  },
  couldntReach: string,
): Promise<{ ok: true; completed: boolean; warning: string | null } | { ok: false; error: string }> {
  if (!isFamilyAnswer(input.answer)) return { ok: false, error: f.errors.answer };
  const answer = input.answer;
  const typedName = cleanText(input.typedName, TYPED_NAME_MAX);
  if (!typedName) return { ok: false, error: e.typedName };
  const code = normalizeSigningCode(input.code);
  if (!code) return { ok: false, error: e.codeShape };
  const open = await openFor(db, input.noticeId, input.studentId, couldntReach, "open");
  if (!open.ok) return open;
  const { view } = open;
  if (!view.copyId) return { ok: false, error: e.codeNone };
  const copyId = view.copyId;
  const slot = view.done + 1;

  const admin = createAdminClient();
  const checked = await admin.rpc("signing_code_check", { p_user: input.userId, p_signer: null, p_copy: copyId, p_code: code });
  const outcome = Array.isArray(checked.data) ? checked.data[0] : null;
  if (checked.error || !outcome) {
    console.error("[documents/signing/family] checking a code failed:", checked.error);
    return { ok: false, error: couldntReach };
  }
  if (outcome.outcome !== "ok" || !outcome.code_id) return { ok: false, error: CODE_OUTCOMES[outcome.outcome] ?? e.codeWrong };

  // The code is used now: from here a failure asks for a new one.
  try {
    const answerWords = f.answers[answer]!;
    const [image, latest] = await Promise.all([
      input.useImage ? signatureImage(db, view.schoolId) : Promise.resolve(null),
      download(view.copyPath ?? view.issuePath),
    ]);
    const font = DEFAULT_DOCUMENT_FONT;
    const stamp = await print(
      await stampHtml({ font, name: typedName, role: f.stampRole(answerWords), typedName, signedAt: new Date(), image: image?.dataAddress ?? null }),
    );
    // The family's own page: a form staff signed in Rahat already carries
    // staff's signatures page, whose slots are theirs.
    const needsPage = (await signaturesPageOf(latest, "family")) === null;
    const signaturesPage = needsPage
      ? await print(
          await signaturesPageHtml({
            font,
            number: view.number,
            title: f.signaturesOf(view.title, view.childName),
            places: Array.from({ length: view.needed }, (_, i) => ({ position: i + 1, role: f.place(i + 1, view.needed), name: null })),
          }),
        )
      : null;
    const next = await appendStamp(latest, stamp, { slot, signaturesPage, kind: "family" });
    const fileId = await fileServerPdf({
      schoolId: view.schoolId,
      userId: input.userId,
      path: signingPath(view.schoolId, copyId, randomUUID()),
      bytes: next,
      name: signedCopyFileName(view.number, view.title, view.childName),
    });
    const recorded = await admin.rpc("record_signature", {
      p_code_id: outcome.code_id,
      p_typed_name: typedName,
      p_agreed_words: f.agreed(view.number, view.title, view.childName, answerWords),
      p_answer: answer,
      p_ip: input.ip,
      p_device: input.device,
      p_image_file: image?.fileId ?? null,
      p_file: fileId,
    });
    if (recorded.error) throw recorded.error;
    if (recorded.data === true) {
      const done = await finishFamilyCopy(db, { noticeId: view.noticeId, studentId: view.studentId, userId: input.userId }, couldntReach);
      return done.ok ? { ok: true, completed: true, warning: null } : { ok: true, completed: false, warning: f.errors.notFinished };
    }
    return { ok: true, completed: false, warning: null };
  } catch (error) {
    console.error("[documents/signing/family] adding a signature failed:", error);
    return { ok: false, error: f.errors.notSigned };
  }
}

/**
 * Step 3: the family's copy finished, once its signatures are in: the
 * certificate of completion appended and the copy completed
 * (complete_signed_copy()). Called by the last signature, or by the parent's
 * Finish after that step failed.
 */
export async function finishFamilyCopy(
  db: Db,
  input: { noticeId: string; studentId: string; userId: string },
  couldntReach: string,
): Promise<FamilyOutcome> {
  const open = await openFor(db, input.noticeId, input.studentId, couldntReach, "finishing");
  if (!open.ok) return open;
  const { view } = open;
  if (!view.copyId || !view.copyPath) return { ok: false, error: f.errors.notReady };
  const copyId = view.copyId;
  const admin = createAdminClient();
  try {
    const [latest, certified] = await Promise.all([download(view.copyPath), admin.rpc("signing_certificate", { p_signing: null, p_copy: copyId })]);
    if (certified.error) throw certified.error;
    const rows: CertificateRow[] = (certified.data ?? []).map((r) => ({
      place: r.place,
      role: r.role_label,
      typedName: r.typed_name,
      email: r.account_email,
      checkedBy: r.checked_by,
      agreedWords: r.agreed_words,
      answer: r.answer,
      ip: r.ip,
      device: r.device,
      signedAt: r.signed_at,
      imageUsed: r.image_used,
      sha256: r.sha256,
    }));
    const c = f.certificate;
    const certificate = await print(
      await certificateHtml({
        font: DEFAULT_DOCUMENT_FONT,
        number: view.number,
        title: view.title,
        schoolName: view.schoolName,
        issuedOn: "",
        sentBy: null,
        sentAt: null,
        completedAt: new Date(),
        rows,
        intro: [
          c.forChild(view.childName, view.place),
          ...(view.schoolName ? [c.from(view.schoolName)] : []),
          ...(view.sentBy && view.sentAt ? [c.sentBy(view.sentBy, signedAtInWords(view.sentAt))] : []),
        ],
        note: view.needed === 2 ? c.twoHands : null,
        howItWorks: c.howItWorks,
      }),
    );
    const final = await appendPages(latest, certificate);
    const fileId = await fileServerPdf({
      schoolId: view.schoolId,
      userId: input.userId,
      path: signingPath(view.schoolId, copyId, randomUUID()),
      bytes: final,
      name: signedCopyFileName(view.number, view.title, view.childName),
    });
    const completed = await admin.rpc("complete_signed_copy", { p_copy: copyId, p_file: fileId });
    if (completed.error) {
      if (completed.error.hint === "signing_not_ready") return { ok: false, error: f.errors.notReady };
      throw completed.error;
    }
    return { ok: true };
  } catch (error) {
    console.error("[documents/signing/family] finishing the signed copy failed:", error);
    return { ok: false, error: f.errors.notFinished };
  }
}
