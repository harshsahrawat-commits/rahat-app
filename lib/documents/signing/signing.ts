/**
 * Signing an issued document, on the server (the signing tail's S2;
 * docs/documents.md, section 4, "Signing"). After the issuer sends it
 * (numberSendAndPrint() in ../issuing.ts), each signer in turn:
 *   1. asks for a code: Rahat makes six digits, keeps only their hash
 *      (signing_code_make(), the secret key, which checks it is their turn
 *      and allows one code a minute and five an hour) and emails them to the
 *      address they sign in with;
 *   2. signs: types their name and the code; Rahat checks the code
 *      (signing_code_check(), five tries, ten minutes), prints their stamp
 *      (their signature photo, or their typed name, with the time in India),
 *      appends it to the newest bytes as an incremental update, keeps the
 *      new file, and records the signature with the exact words they agreed
 *      to, their IP address and device (record_signature()).
 * When every signature is in, the issuer's own signature (as the last
 * signer) or their tap completes it: the certificate of completion is
 * appended last and those bytes become the issue's PDF (complete_signing(),
 * which calls finish_issue()), so it checks as valid from then on.
 *
 * The person's own client reads where the signing stands (signing_page(),
 * which only its sender, its signers and whoever may read its issue can
 * call) and taps or withdraws; the secret key does only what the database
 * keeps for Rahat's server. Each step's file begins with the one before,
 * byte for byte (pdf.ts).
 *
 * Server only.
 */

import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Database } from "@/lib/supabase/database.types";
import { readData } from "@/lib/supabase/read-guard";
import { dayInWords } from "@/lib/school/dates";
import { sendSigningCode } from "@/lib/email/signing-code";
import { fileServerPdf, issuedFileName, signingPath } from "../issuing";
import { readDocumentLook } from "../look-read";
import { printPdf } from "../print/pdf";
import { cleanText, WORKSPACE_BUCKET } from "../rules";
import { SIGNING_WORDS, TYPED_NAME_MAX } from "../words";
import { hashSigningCode, makeSigningCode, normalizeSigningCode } from "./codes";
import { certificateHtml, signaturesPageHtml, stampHtml, type CertificateRow } from "./pages";
import { appendPages, appendStamp, signaturesPageOf, type StampBox } from "./pdf";

type Db = SupabaseClient<Database>;

const e = SIGNING_WORDS.errors;

export type SignerView = {
  id: string;
  position: number;
  role: string;
  userId: string | null;
  name: string | null;
  /** Who signs the place now: whoever signed it, or for a leaver's place still to sign her post's next holder (L7a). */
  holderId: string | null;
  holderName: string | null;
  signedAt: string | null;
  typedName: string | null;
  box: StampBox | null;
};

/** A signing as signing_page() shows it to the signed-in person. */
export type SigningView = {
  id: string;
  schoolId: string;
  issueId: string;
  number: string;
  title: string;
  kind: string;
  issuedOn: string;
  sentBy: string | null;
  sentByName: string | null;
  sentAt: string;
  completes: "issuer_signs" | "issuer_taps";
  status: "printing" | "waiting" | "complete" | "withdrawn";
  latestPath: string | null;
  /** The signed-in person's next place to sign, and whether it is their turn. */
  mySignerId: string | null;
  myTurn: boolean;
  signers: SignerView[];
};

export type SigningOutcome = { ok: true } | { ok: false; error: string };

function asSigners(raw: unknown): SignerView[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((x: Record<string, unknown>) => {
    const box = x.box as Record<string, number> | null;
    return {
      id: String(x.id),
      position: Number(x.position),
      role: String(x.role),
      userId: typeof x.user_id === "string" ? x.user_id : null,
      name: typeof x.name === "string" ? x.name : null,
      holderId: typeof x.holder_id === "string" ? x.holder_id : null,
      holderName: typeof x.holder_name === "string" ? x.holder_name : null,
      signedAt: typeof x.signed_at === "string" ? x.signed_at : null,
      typedName: typeof x.typed_name === "string" ? x.typed_name : null,
      box: box ? { page: box.page!, x: box.x!, y: box.y!, w: box.w!, h: box.h! } : null,
    };
  });
}

/** Where a signing stands, as the signed-in person may see it; null when they may not, or it isn't there. Throws when the read fails. */
export async function readSigning(db: Db, signingId: string): Promise<SigningView | null> {
  const rows = readData(await db.rpc("signing_page", { p_signing: signingId }));
  const r = rows?.[0];
  if (!r) return null;
  return {
    id: r.signing_id,
    schoolId: r.school_id,
    issueId: r.issue_id,
    number: r.number,
    title: r.title,
    kind: r.kind,
    issuedOn: r.issued_on,
    sentBy: r.sent_by,
    sentByName: r.sent_by_name,
    sentAt: r.sent_at,
    completes: r.completes as SigningView["completes"],
    status: r.status as SigningView["status"],
    latestPath: r.latest_path,
    mySignerId: r.my_signer_id,
    myTurn: r.my_turn === true,
    signers: asSigners(r.signers),
  };
}

/** A file in the private bucket, read with the secret key (family.ts reads with it too). */
export async function download(path: string): Promise<Uint8Array> {
  const { data, error } = await createAdminClient().storage.from(WORKSPACE_BUCKET).download(path);
  if (error || !data) throw error ?? new Error(`nothing at ${path}`);
  return new Uint8Array(await data.arrayBuffer());
}

/** Prints once, and once more if the first try fails (a cold Chromium can time out). */
export async function print(html: string): Promise<Uint8Array> {
  try {
    return await printPdf(html);
  } catch (error) {
    console.error("[documents/signing] printing failed (try 1 of 2):", error);
    return printPdf(html);
  }
}

/** Reads the signing for a signer: their place, when it is their turn. */
async function myPlace(db: Db, signingId: string, couldntReach: string) {
  let view: SigningView | null;
  try {
    view = await readSigning(db, signingId);
  } catch (error) {
    console.error("[documents/signing] reading the signing failed:", error);
    return { ok: false as const, error: couldntReach };
  }
  if (!view || view.status === "complete" || view.status === "withdrawn" || view.status === "printing") {
    return { ok: false as const, error: e.notOpen };
  }
  const signer = view.signers.find((s) => s.id === view.mySignerId);
  if (!signer || !view.myTurn) return { ok: false as const, error: e.notYourTurn };
  return { ok: true as const, view, signer };
}

/**
 * Step 1: a fresh code emailed to the signer, when it is their turn. The
 * database keeps only its hash and refuses more than one a minute and five
 * an hour.
 */
export async function requestSigningCode(
  db: Db,
  input: { signingId: string; userId: string; email: string | null },
  couldntReach: string,
): Promise<SigningOutcome> {
  const place = await myPlace(db, input.signingId, couldntReach);
  if (!place.ok) return place;
  const { view, signer } = place;
  if (!input.email) return { ok: false, error: e.codeNotSent };
  const { id, code } = makeSigningCode();
  const made = await createAdminClient().rpc("signing_code_make", {
    p_code_id: id,
    p_user: input.userId,
    p_signer: signer.id,
    p_copy: null,
    p_code_hash: hashSigningCode(id, code),
  });
  if (made.error) {
    if (made.error.hint === "signing_code") return { ok: false, error: e.codeTooSoon };
    if (made.error.hint === "signing_turn") return { ok: false, error: e.notYourTurn };
    if (made.error.hint === "signing_not_open") return { ok: false, error: e.notOpen };
    console.error("[documents/signing] keeping a code failed:", made.error);
    return { ok: false, error: couldntReach };
  }
  let school: string;
  try {
    school = (await readDocumentLook(db, view.schoolId)).schoolName;
  } catch (error) {
    console.error("[documents/signing] reading the school's name failed:", error);
    return { ok: false, error: couldntReach };
  }
  const sent = await sendSigningCode({ to: input.email, name: signer.holderName ?? signer.name ?? "", code, number: view.number, title: view.title, school });
  if (!sent.ok) return { ok: false, error: e.codeNotSent };
  return { ok: true };
}

/** A checked code's outcome in words (family.ts says them too). */
export const CODE_OUTCOMES: Record<string, string> = {
  none: e.codeNone,
  used: e.codeUsed,
  expired: e.codeExpired,
  tries: e.codeTries,
  wrong: e.codeWrong,
};

/** The signer's photo of their handwritten signature, as a data address, and its file; null when they have none. */
export async function signatureImage(db: Db, schoolId: string): Promise<{ fileId: string; dataAddress: string } | null> {
  const row = readData(await db.rpc("my_signature_image", { p_school_id: schoolId }))?.[0];
  if (!row) return null;
  const type = /\.png$/i.test(row.storage_path) ? "image/png" : /\.jpe?g$/i.test(row.storage_path) ? "image/jpeg" : null;
  if (!type) return null;
  const bytes = await download(row.storage_path);
  return { fileId: row.file_id, dataAddress: `data:${type};base64,${Buffer.from(bytes).toString("base64")}` };
}

/**
 * Step 2: the signature. The typed name and the code are checked first; a
 * wrong code spends one of its five tries and nothing else happens. Then the
 * stamp is appended and the signature recorded; when it is the last one and
 * the issuer's own signature completes the signing, it completes.
 */
export async function signDocument(
  db: Db,
  input: {
    signingId: string;
    userId: string;
    code: unknown;
    typedName: unknown;
    /** Place their signature photo, when they keep one; otherwise the typed name stands in. */
    useImage: boolean;
    ip: string | null;
    device: string | null;
  },
  couldntReach: string,
): Promise<{ ok: true; completed: boolean; warning: string | null } | { ok: false; error: string }> {
  const typedName = cleanText(input.typedName, TYPED_NAME_MAX);
  if (!typedName) return { ok: false, error: e.typedName };
  const code = normalizeSigningCode(input.code);
  if (!code) return { ok: false, error: e.codeShape };
  const place = await myPlace(db, input.signingId, couldntReach);
  if (!place.ok) return place;
  const { view, signer } = place;

  const admin = createAdminClient();
  const checked = await admin.rpc("signing_code_check", { p_user: input.userId, p_signer: signer.id, p_copy: null, p_code: code });
  const answer = Array.isArray(checked.data) ? checked.data[0] : null;
  if (checked.error || !answer) {
    console.error("[documents/signing] checking a code failed:", checked.error);
    return { ok: false, error: couldntReach };
  }
  if (answer.outcome !== "ok" || !answer.code_id) return { ok: false, error: CODE_OUTCOMES[answer.outcome] ?? e.codeWrong };

  // The code is used now: from here a failure asks for a new one.
  try {
    if (!view.latestPath) throw new Error("the signing has no bytes");
    const [look, image, latest] = await Promise.all([
      readDocumentLook(db, view.schoolId),
      input.useImage ? signatureImage(db, view.schoolId) : Promise.resolve(null),
      download(view.latestPath),
    ]);
    const stamp = await print(
      await stampHtml({ font: look.font, name: signer.holderName ?? signer.name ?? typedName, role: signer.role, typedName, signedAt: new Date(), image: image?.dataAddress ?? null }),
    );
    let next: Uint8Array;
    if (signer.box) {
      next = await appendStamp(latest, stamp, { box: signer.box });
    } else {
      // The signatures page lines only the signers with no place in the document, in order, with no gaps.
      const unplaced = view.signers.filter((s) => !s.box);
      const slot = unplaced.findIndex((s) => s.id === signer.id) + 1;
      const needsPage = (await signaturesPageOf(latest)) === null;
      const signaturesPage = needsPage
        ? await print(
            await signaturesPageHtml({
              font: look.font,
              number: view.number,
              title: view.title,
              // The page is printed once and never changes: a place still to sign keeps its signer's
              // own name, since who signs a leaver's place in her stead can still change (L7a).
              places: unplaced.map((s, i) => ({
                position: s.position,
                slot: i + 1,
                role: s.role,
                name: s.id === signer.id || s.signedAt ? (s.holderName ?? s.name) : s.name,
              })),
            }),
          )
        : null;
      next = await appendStamp(latest, stamp, { slot, signaturesPage });
    }
    const fileId = await fileServerPdf({
      schoolId: view.schoolId,
      userId: input.userId,
      path: signingPath(view.schoolId, view.id, randomUUID()),
      bytes: next,
      name: issuedFileName(view.number, view.title),
    });
    const recorded = await admin.rpc("record_signature", {
      p_code_id: answer.code_id,
      p_typed_name: typedName,
      p_agreed_words: SIGNING_WORDS.agreed(view.number, view.title, signer.role),
      p_answer: null,
      p_ip: input.ip,
      p_device: input.device,
      p_image_file: image?.fileId ?? null,
      p_file: fileId,
    });
    if (recorded.error) throw recorded.error;
    if (recorded.data === true && view.completes === "issuer_signs") {
      const done = await completeSigning(db, { signingId: view.id, userId: input.userId }, couldntReach);
      return done.ok ? { ok: true, completed: true, warning: null } : { ok: true, completed: false, warning: e.notCompleted(view.number) };
    }
    return { ok: true, completed: false, warning: null };
  } catch (error) {
    console.error("[documents/signing] adding a signature failed:", error);
    return { ok: false, error: e.notSigned };
  }
}

/**
 * The end: the certificate of completion appended to the bytes with every
 * signature, and those bytes filed as the issue's PDF (complete_signing()),
 * which shows a child's document to the family when the issuer asked. Called
 * by the issuer's own last signature, or after their tap.
 */
export async function completeSigning(db: Db, input: { signingId: string; userId: string }, couldntReach: string): Promise<SigningOutcome> {
  let view: SigningView | null;
  try {
    view = await readSigning(db, input.signingId);
  } catch (error) {
    console.error("[documents/signing] reading the signing failed:", error);
    return { ok: false, error: couldntReach };
  }
  if (!view || view.status !== "waiting" || !view.latestPath) return { ok: false, error: e.notOpen };
  const admin = createAdminClient();
  try {
    const [look, latest, certified] = await Promise.all([
      readDocumentLook(db, view.schoolId),
      download(view.latestPath),
      admin.rpc("signing_certificate", { p_signing: view.id, p_copy: null }),
    ]);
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
    const certificate = await print(
      await certificateHtml({
        font: look.font,
        number: view.number,
        title: view.title,
        schoolName: look.schoolName,
        issuedOn: dayInWords(view.issuedOn) ?? view.issuedOn,
        sentBy: view.sentByName,
        sentAt: view.sentAt,
        completedAt: new Date(),
        rows,
      }),
    );
    const final = await appendPages(latest, certificate);
    const fileId = await fileServerPdf({
      schoolId: view.schoolId,
      userId: input.userId,
      path: signingPath(view.schoolId, view.id, randomUUID()),
      bytes: final,
      name: issuedFileName(view.number, view.title),
    });
    const completed = await admin.rpc("complete_signing", { p_signing: view.id, p_file: fileId });
    if (completed.error) {
      if (completed.error.hint === "signing_issue") return { ok: false, error: e.replacedMeanwhile };
      if (completed.error.hint === "documents_letter_standing") return { ok: false, error: e.letterStanding };
      if (completed.error.hint === "signing_not_ready") return { ok: false, error: e.notReady };
      if (completed.error.hint === "signing_not_open") return { ok: false, error: e.notOpen };
      throw completed.error;
    }
    return { ok: true };
  } catch (error) {
    console.error("[documents/signing] completing failed:", error);
    return { ok: false, error: e.notCompleted(view.number) };
  }
}

/** The issuer's tap once everyone has signed (tap_to_complete(), as the person), then the end. Tapping again after a failed end tries the end again. */
export async function tapToComplete(db: Db, input: { signingId: string; userId: string }, couldntReach: string): Promise<SigningOutcome> {
  const { error } = await db.rpc("tap_to_complete", { p_signing: input.signingId });
  if (error) {
    if (error.hint === "signing_not_issuer" || error.code === "42501") return { ok: false, error: e.notIssuer };
    if (error.hint === "signing_not_ready") return { ok: false, error: e.notReady };
    if (error.hint === "signing_not_open") return { ok: false, error: e.notOpen };
    console.error("[documents/signing] tap_to_complete failed:", error);
    return { ok: false, error: couldntReach };
  }
  return completeSigning(db, input, couldntReach);
}

/** The issuer withdraws a signing that has not completed (withdraw_signing(), as the person): its issue never checks as valid. */
export async function withdrawSigning(db: Db, signingId: string, couldntReach: string): Promise<SigningOutcome> {
  const { error } = await db.rpc("withdraw_signing", { p_signing: signingId });
  if (error) {
    if (error.hint === "signing_not_issuer" || error.code === "42501") return { ok: false, error: e.notIssuer };
    if (error.hint === "signing_not_open") return { ok: false, error: e.notOpen };
    console.error("[documents/signing] withdraw_signing failed:", error);
    return { ok: false, error: couldntReach };
  }
  return { ok: true };
}
