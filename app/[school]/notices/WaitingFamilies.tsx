/**
 * The families a notice with a deadline is still waiting on, by the child's
 * name (lib/notices/waiting-families.ts; docs/communication.md,
 * decisions 11 and 19): on the notice's page for its sender, the principal
 * and the admin, grouped by Section, and on "Your Class" for the Class
 * teacher, their Section's alone. A family with a parent on Rahat can be
 * written to about the child (a new message, the family chosen); one with
 * none says so. Plain links (#252). Where the notice carries a form
 * families sign and the person follows these families' answers, each family
 * also has "Signed on paper", for a slip returned signed in ink (should-have
 * a80; PaperSlip.tsx).
 */

import { bySection, WAITING_FAMILIES_WORDS as WORDS, type WaitingFamily } from "@/lib/notices/waiting-families";
import PaperSlip from "./PaperSlip";

export default function WaitingFamilies({
  school,
  families,
  grouped,
  canMessage,
  paperNotice = null,
}: {
  school: string;
  families: readonly WaitingFamily[];
  /** Headed by Section, for a notice that reached several. */
  grouped: boolean;
  /** Offer "Message family" (the person may write to the child's family). */
  canMessage: boolean;
  /** The notice, where the person may record a family's form signed on paper (paper_form_notices()). */
  paperNotice?: string | null;
}) {
  if (!grouped) return <FamilyRows school={school} families={families} canMessage={canMessage} paperNotice={paperNotice} />;
  const groups = bySection(families);
  return (
    <div className="space-y-3">
      {groups.map((g) => (
        <details key={g.sectionId ?? "none"} open={groups.length <= 3} className="rounded-md border border-border bg-bg px-4 sm:px-5">
          <summary className="cursor-pointer py-3 text-[16px] font-semibold text-text">{WORDS.section(g.label, g.families.length)}</summary>
          <FamilyRows school={school} families={g.families} canMessage={canMessage} paperNotice={paperNotice} />
        </details>
      ))}
    </div>
  );
}

function FamilyRows({
  school,
  families,
  canMessage,
  paperNotice,
}: {
  school: string;
  families: readonly WaitingFamily[];
  canMessage: boolean;
  paperNotice: string | null;
}) {
  return (
    <ul className="flex flex-col divide-y divide-border">
      {families.map((f) => (
        <li key={f.studentId} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
          <span className="mr-auto text-[18px] leading-[1.4] text-text">{f.name}</span>
          <span className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {!f.onRahat ? (
              <span className="text-[15px] leading-[1.5] text-muted">{WORDS.offRahat}</span>
            ) : canMessage ? (
              <a
                href={`/${school}/messages/new?child=${encodeURIComponent(f.studentId)}`}
                aria-label={WORDS.messageAria(f.name)}
                className="text-[15px] font-medium text-text underline decoration-muted/40 underline-offset-4 hover:decoration-text"
              >
                {WORDS.message}
              </a>
            ) : null}
          </span>
          {paperNotice ? <PaperSlip school={school} noticeId={paperNotice} studentId={f.studentId} name={f.name} /> : null}
        </li>
      ))}
    </ul>
  );
}
