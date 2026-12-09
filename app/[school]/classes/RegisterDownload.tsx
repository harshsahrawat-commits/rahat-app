/**
 * "Download a month" on a Section's two attendance pages (audit F-169;
 * Harsh, 5 December 2026): the month to take (those of the Section's school
 * year that have begun, the newest first), then "PDF" or "Excel". A plain
 * form that asks the download route for the file (app/api/sections/
 * [sectionId]/attendance-register/route.ts), so nothing here needs a script
 * and the browser saves the file without leaving the page.
 *
 * Shown only to those the route would let in (mayDownloadRegister, asked
 * with the same reads), so a page never offers what the route refuses: the
 * Section's Class teacher, the principal, the admin and the office, and not
 * Mr Dev (teacher; Maths, Class 6) on 3-A's page, who reads its marks but
 * does not keep it.
 */

import { readMonthsOffered } from "@/lib/attendance/month-register-read";
import { mayDownloadRegister, registerDownloadPath, REGISTER_DOWNLOAD_FIELDS as FIELDS, REGISTER_DOWNLOAD_WORDS as WORDS } from "@/lib/attendance/register-download";
import { PROSE } from "@/lib/page-frame";
import type { StaffActor } from "@/lib/school/staff-actor";
import { PrimaryButton, SecondaryButton } from "../admin/ui/buttons";
import { SelectField } from "../admin/ui/fields";
import { readRegisterAccess } from "./register-download-access";

export default async function RegisterDownload({ actor, sectionId }: { actor: StaffActor; sectionId: string }) {
  if (!mayDownloadRegister(await readRegisterAccess(actor), sectionId)) return null;
  const months = await readMonthsOffered(actor.supabase, actor.schoolId, sectionId);
  if (months.length === 0) return null;
  return (
    <section aria-labelledby="register-download" className="mt-12">
      <h2 id="register-download" className="font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight">
        {WORDS.heading}
      </h2>
      <p className={`mt-2 text-muted text-[15px] leading-[1.55] ${PROSE}`}>{WORDS.hint}</p>
      <form method="get" action={registerDownloadPath(sectionId)} className="mt-4 flex flex-wrap items-end gap-3">
        <input type="hidden" name={FIELDS.school} value={actor.schoolId} />
        <SelectField id="register-month" name={FIELDS.month} label={WORDS.month} defaultValue={months[0]!.key}>
          {months.map((m) => (
            <option key={m.key} value={m.key}>
              {m.label}
            </option>
          ))}
        </SelectField>
        <PrimaryButton type="submit" name={FIELDS.kind} value="pdf">
          {WORDS.pdf}
        </PrimaryButton>
        <SecondaryButton type="submit" name={FIELDS.kind} value="xlsx">
          {WORDS.excel}
        </SecondaryButton>
      </form>
    </section>
  );
}
