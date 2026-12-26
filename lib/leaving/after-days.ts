/**
 * Later payslips and the relieving letter by email (L13 of
 * docs/leaving-plan.md, Part 9 and check 8; the answer key in
 * /mnt/project-files/planning/leaving/L13-plan-3-dec.md). Once a member of
 * staff's days on "Your time at the school" are over they no longer sign in
 * to Rahat, so a payslip of theirs the accounts office saves after that, and
 * a relieving letter the admin issues after that, goes to them by email at
 * the address they signed in with, the PDF attached: the payslip printed
 * exactly as its own download prints it (app/api/pay/[payslipId]/pdf), the
 * letter as the PDF filed on Issue. Inside their days they read both on
 * "Your time at the school", and someone still on the staff reads them in
 * My pay, so neither is emailed.
 *
 * Everything is read as the person saving or issuing, so the database
 * decides what they may read; only the letter's bytes come from the private
 * bucket with the secret key, once their own read of its file has succeeded,
 * as the letter's own download does (app/api/issued/[issueId]/pdf). Nothing
 * is recorded: the person who saved is told at once who it reached and who
 * it could not, so they can send it themselves. A reply to either email
 * reaches that person at the school, not Rahat, as a transfer package's
 * does (app/actions/transfer-package.ts).
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { downloadName } from "@/lib/documents/print/downloads";
import { WORKSPACE_BUCKET } from "@/lib/documents/rules";
import { printPdf } from "@/lib/documents/print/pdf";
import { sendEmail, sendTrackedEmail, type SendEmailInput } from "@/lib/email/resend";
import { dayWords, monthWords, payslipView } from "@/lib/pay/payslip";
import { namesInMonth } from "@/lib/pay/salaries-reads";
import { payslipTitle, printablePayslip } from "@/lib/pay/print";
import { readSchoolSettings } from "@/lib/settings/read";
import { createAdminClient } from "@/lib/supabase/admin";
import { readData } from "@/lib/supabase/read-guard";
import { daysOver } from "./leaver-days";

export { daysOver } from "./leaver-days";

type Db = SupabaseClient<Database>;

/** Who it reached, by name and address, and who it could not, by name. */
export type AfterDaysEmails = { emailed: { name: string; to: string }[]; failed: string[] };

const NONE: AfterDaysEmails = { emailed: [], failed: [] };

/** The address of the person saving or issuing, whom a leaver's reply should reach; null when it cannot be read. */
async function replyAddress(db: Db): Promise<string | null> {
  const { data } = await db.auth.getUser();
  return (data.user as { email?: string | null } | null)?.email?.trim() || null;
}

/** Sends it with replies going to that person at the school, or with Rahat's usual reply address when there is none. */
async function sendFromSchool(email: SendEmailInput, replyTo: string | null) {
  return replyTo ? sendTrackedEmail({ ...email, replyTo }) : sendEmail(email);
}

/** "Imran Khan", "Imran Khan and Ritu Das", "Imran Khan, Ritu Das and Asha Rao". */
function names(list: readonly string[]): string {
  if (list.length <= 1) return list.join("");
  return `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`;
}

export const AFTER_DAYS_WORDS = {
  payslip: {
    subject: (month: string, school: string) => `Your payslip for ${month} from ${school}`,
    // handedOn: the admin account's earlier holder, who may still work at the school (#1969).
    text: (p: { name: string; month: string; school: string; paidOn: string | null; handedOn?: boolean }) =>
      [
        `Dear ${p.name},`,
        "",
        `${p.school} has saved your payslip for ${p.month}. It is attached as a PDF.${p.paidOn ? ` It shows you were paid on ${dayWords(p.paidOn)}.` : ""}`,
        "",
        `${
          p.handedOn
            ? "You no longer sign in to Rahat with the school's admin account, so this payslip comes to you by email."
            : "Your time in Rahat after your last day at the school is over, so your payslips now come to you by email."
        } For any question about it, please write to the school.`,
        "",
        "With regards,",
        p.school,
        "",
        "Sent through Rahat.",
      ].join("\n"),
  },
  letter: {
    subject: (school: string) => `Your relieving letter from ${school}`,
    text: (p: { name: string; number: string; school: string }) =>
      [
        `Dear ${p.name},`,
        "",
        `${p.school} has issued your relieving letter, number ${p.number}. It is attached as a PDF. Anyone who needs to confirm it is genuine can scan the QR code at its foot.`,
        "",
        "With regards,",
        p.school,
        "",
        "Sent through Rahat.",
      ].join("\n"),
  },
  /** What the accounts office reads after saving pay. */
  payslipsNote: (r: AfterDaysEmails): string | null =>
    [
      r.emailed.length > 0
        ? `Emailed to ${names(r.emailed.map((x) => x.name))}, who no longer ${r.emailed.length === 1 ? "signs" : "sign"} in to Rahat, with the payslip attached.`
        : null,
      r.failed.length > 0 ? `Rahat could not email the payslip to ${names(r.failed)}: download it from their row and send it to them yourself.` : null,
    ]
      .filter((x): x is string => x !== null)
      .join(" ") || null,
  /** What the admin reads after the relieving letter is issued. */
  letterNote: (r: AfterDaysEmails): string | null =>
    [
      r.emailed.length > 0
        ? `Emailed to ${names(r.emailed.map((x) => x.name))}, who no longer ${r.emailed.length === 1 ? "signs" : "sign"} in to Rahat, with the letter attached.`
        : null,
      r.failed.length > 0 ? `Rahat could not email the letter to ${names(r.failed)}: download it and send it to them yourself.` : null,
    ]
      .filter((x): x is string => x !== null)
      .join(" ") || null,
  /** When Rahat could not even read who should get it by email. */
  unchecked:
    "Rahat could not check whether someone who no longer signs in to Rahat should get this by email: if so, download it and send it to them yourself.",
};

const w = AFTER_DAYS_WORDS;

type Person = { id: string; full_name: string | null; email: string | null; left_on: string | null };
const nameOf = (p: Person) => p.full_name?.trim() || p.email?.trim() || "";

/** The school's name and how many days a leaver keeps Rahat, as the person asking reads them. */
async function schoolFacts(db: Db, schoolId: string): Promise<{ name: string; accessDays: number }> {
  const [school, settings] = await Promise.all([
    db.from("schools").select("name").eq("id", schoolId).maybeSingle().then(readData),
    readSchoolSettings(db as never, schoolId),
  ]);
  return { name: school?.name ?? "", accessDays: settings.leaverAccessDays };
}

/**
 * After the accounts office saves pay (a month's sheet, or ticks paid): each
 * new payslip of the save whose person's days in Rahat are over is emailed to
 * them. With onlyPaid, a payslip ticked back to "not paid yet", a mistake put
 * right, is not.
 */
export async function emailPayslipsAfterDays(
  db: Db,
  r: { schoolId: string; batchId: string; today: string; onlyPaid?: boolean },
): Promise<AfterDaysEmails> {
  const slips =
    readData(
      await db
        .from("payslips")
        .select("id, school_id, staff_id, month, version, paid_on, net, gross, deductions, lines, adds_up, sheet_code, created_at")
        .eq("school_id", r.schoolId)
        .eq("batch_id", r.batchId),
    ) ?? [];
  const wanted = slips.filter((s) => !r.onlyPaid || s.paid_on !== null);
  if (wanted.length === 0) return NONE;
  const people =
    readData(
      await db
        .from("staff")
        .select("id, full_name, email, left_on")
        .eq("school_id", r.schoolId)
        .in("id", [...new Set(wanted.map((s) => s.staff_id))]),
    ) ?? [];
  // Someone still on the staff, or with no last day, reads it in My pay.
  const leftBy = new Map((people as Person[]).filter((p) => p.left_on !== null && p.left_on < r.today).map((p) => [p.id, p] as const));
  // A payslip of a month an admin account's earlier holder held (audit F-039)
  // is that person's, by the name and sign-in address the account carried
  // then, as Salaries and the payslip's own download name it. They no longer
  // sign in to Rahat from the hand-over on, so it goes to them by email
  // whatever the account's own last day: Anita's December payslip saved on
  // 1 January reaches Anita, never Kavita, who holds the account now.
  const months = [...new Set(wanted.map((s) => s.month))];
  const heldThen = new Map(await Promise.all(months.map(async (m) => [m, await namesInMonth(db, r.schoolId, m)] as const)));
  const earlierHolder = (slip: { staff_id: string; month: string }) => heldThen.get(slip.month)?.get(slip.staff_id) ?? null;
  if (![...wanted].some((s) => earlierHolder(s) || leftBy.has(s.staff_id))) return NONE;
  const school = await schoolFacts(db, r.schoolId);
  const replyTo = await replyAddress(db);

  const out: AfterDaysEmails = { emailed: [], failed: [] };
  for (const slip of wanted) {
    const before = earlierHolder(slip);
    const person = leftBy.get(slip.staff_id);
    if (!before && (!person || !daysOver(person.left_on, school.accessDays, r.today))) continue;
    const name = before ? before.name : nameOf(person!);
    const to = (before ? before.email : person!.email)?.trim() ?? "";
    if (!to) {
      out.failed.push(name);
      continue;
    }
    try {
      const printed = { school: school.name, person: before ? before.name : (person!.full_name ?? ""), view: payslipView(slip), replacedOn: null };
      const bytes = await printPdf(await printablePayslip(printed));
      const month = monthWords(slip.month);
      const sent = await sendFromSchool(
        {
          to,
          subject: w.payslip.subject(month, school.name),
          text: w.payslip.text({ name, month, school: school.name, paidOn: slip.paid_on, handedOn: before !== null }),
          attachments: [{ filename: downloadName(payslipTitle(printed), "pdf"), content: bytes, contentType: "application/pdf" }],
        },
        replyTo,
      );
      if (sent.ok) out.emailed.push({ name, to });
      else {
        console.error("[leaving/after-days] a payslip's email did not go:", sent.skipped ? "skipped" : sent.error);
        out.failed.push(name);
      }
    } catch (error) {
      console.error("[leaving/after-days] printing or emailing a payslip failed:", error);
      out.failed.push(name);
    }
  }
  return out;
}

/**
 * After the admin issues a letter about a member of staff (the relieving
 * letter), on Issue or when its signing completes: if that person's days in
 * Rahat are over, it is emailed to them with the PDF filed on Issue. A
 * document about nobody, or about a child, is never sent this way.
 */
export async function emailLetterAfterDays(db: Db, r: { schoolId: string; issueId: string; today: string }): Promise<AfterDaysEmails> {
  const issue = readData(
    await db
      .from("issued_documents")
      .select("id, school_id, staff_id, number, title, pdf_file_id")
      .eq("school_id", r.schoolId)
      .eq("id", r.issueId)
      .maybeSingle(),
  );
  if (!issue?.staff_id || !issue.pdf_file_id) return NONE;
  const person = readData(
    await db.from("staff").select("id, full_name, email, left_on").eq("school_id", r.schoolId).eq("id", issue.staff_id).maybeSingle(),
  ) as Person | null;
  if (!person?.left_on || person.left_on >= r.today) return NONE;
  const school = await schoolFacts(db, r.schoolId);
  if (!daysOver(person.left_on, school.accessDays, r.today)) return NONE;
  const name = nameOf(person);
  const to = person.email?.trim() ?? "";
  if (!to) return { emailed: [], failed: [name] };
  try {
    const file = readData(await db.from("files").select("storage_path").eq("school_id", r.schoolId).eq("id", issue.pdf_file_id).maybeSingle());
    if (!file?.storage_path) throw new Error("the letter's file is not readable");
    const got = await createAdminClient().storage.from(WORKSPACE_BUCKET).download(file.storage_path);
    if (got.error || !got.data) throw got.error ?? new Error("the letter's file did not download");
    const bytes = new Uint8Array(await got.data.arrayBuffer());
    if (bytes.byteLength === 0) throw new Error("the letter's file is empty");
    const sent = await sendFromSchool(
      {
        to,
        subject: w.letter.subject(school.name),
        text: w.letter.text({ name, number: issue.number, school: school.name }),
        // Its download's name, with what Windows or macOS would refuse in a file name taken out.
        attachments: [{ filename: downloadName(`${issue.number.replaceAll("/", "-")} ${issue.title}`, "pdf"), content: bytes, contentType: "application/pdf" }],
      },
      await replyAddress(db),
    );
    if (sent.ok) return { emailed: [{ name, to }], failed: [] };
    console.error("[leaving/after-days] the letter's email did not go:", sent.skipped ? "skipped" : sent.error);
  } catch (error) {
    console.error("[leaving/after-days] fetching or emailing the letter failed:", error);
  }
  return { emailed: [], failed: [name] };
}

/** The same, for a signing that has just completed: its issue's letter. */
export async function emailSignedLetterAfterDays(db: Db, r: { schoolId: string; signingId: string; today: string }): Promise<AfterDaysEmails> {
  const signing = readData(await db.from("document_signings").select("issue_id").eq("school_id", r.schoolId).eq("id", r.signingId).maybeSingle());
  if (!signing?.issue_id) return NONE;
  return emailLetterAfterDays(db, { schoolId: r.schoolId, issueId: signing.issue_id, today: r.today });
}

/**
 * Whether a save's key was used before this press: a second press of the
 * same Save, after the first's answer was lost, which record_pay_sheet() and
 * mark_pay() answer with the first save's counts again and which must not
 * email again. Asked before the save; null when it could not be read. (Two
 * presses at the very same moment could both read "not used": the screens
 * keep a press from starting while one is under way.)
 */
export async function payKeyUsed(db: Db, r: { schoolId: string; key: string }): Promise<boolean | null> {
  const { data, error } = await db.from("pay_batches").select("id").eq("school_id", r.schoolId).eq("id", r.key).maybeSingle();
  if (error) {
    console.error("[leaving/after-days] reading whether the save's key was used failed:", error);
    return null;
  }
  return data !== null;
}

/**
 * For the save actions: email the save's payslips to whoever's days are over,
 * and say what happened in one line for the accounts office (null when
 * nobody needed an email). The save itself has happened; nothing here undoes it.
 */
export async function emailPayslipsNote(
  db: Db,
  r: { schoolId: string; batchId: string; today: string; onlyPaid?: boolean; keyUsed: boolean | null },
): Promise<string | null> {
  // A second press of the same Save emailed already, the first time.
  if (r.keyUsed === true) return null;
  if (r.keyUsed === null) return w.unchecked;
  try {
    return w.payslipsNote(await emailPayslipsAfterDays(db, r));
  } catch (error) {
    console.error("[leaving/after-days] reading a save's payslips failed:", error);
    return w.unchecked;
  }
}

/** For Issue and a completed signing: email the letter if its person's days are over, and say so in one line for the admin. */
export async function emailLetterNote(
  db: Db,
  r: { schoolId: string; today: string } & ({ issueId: string } | { signingId: string }),
): Promise<string | null> {
  try {
    return w.letterNote(
      "issueId" in r
        ? await emailLetterAfterDays(db, { schoolId: r.schoolId, issueId: r.issueId, today: r.today })
        : await emailSignedLetterAfterDays(db, { schoolId: r.schoolId, signingId: r.signingId, today: r.today }),
    );
  } catch (error) {
    console.error("[leaving/after-days] reading an issued letter failed:", error);
    return w.unchecked;
  }
}
