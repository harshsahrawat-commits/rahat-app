"use client";

import { useState } from "react";
import { PrimaryButton } from "@/app/[school]/admin/ui/buttons";
import { FormMessage } from "@/app/[school]/admin/ui/fields";
import { markAttendance, saveAttendanceNote } from "@/app/actions/attendance";
import { ABSENCE_WORDS, markedLine, type RegisterOffer } from "@/lib/requests/absence";

const words = ABSENCE_WORDS.staff;

/**
 * What a family's absence note offers its recipient about the day's register
 * (capability 3, R7; the owner's answer 17 of 9 November 2026), worked out on
 * the page from the mark as it stands (lib/requests/absence.ts,
 * registerOffer):
 *
 *   - a reason: "Add to note", showing the note it will
 *     write ("Unwell (Sunita Mehta)" after whatever the note says), or that
 *     the note says it already, or that it has no room for it;
 *   - "was at school": "Mark present", or that the mark
 *     is present already;
 *   - once the register for that day can't change: says so, proposes nothing.
 *
 * Each press is the register's own action (app/actions/attendance.ts), which
 * checks the day and the person again, so nothing new can write the register.
 */
export default function RegisterNoteControls({
  school,
  offer,
  where,
  dayLabel,
  childName,
  askerName,
  side,
}: {
  school: string;
  offer: RegisterOffer;
  /** The mark's place: its Section, the child and the day. */
  where: { sectionId: string; studentId: string; day: string } | null;
  /** "today", "yesterday" or "3 November". */
  dayLabel: string;
  /** The child's first name. */
  childName: string;
  askerName: string;
  /** Whether the person reads the note as its asker: their own family's, which is theirs to close (#934). */
  side: "asker" | "recipient";
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  if (offer.kind === "none") return null;
  const line = (text: string) => <p className="mt-6 max-w-[860px] text-[15px] leading-[1.5] text-muted">{text}</p>;
  if (offer.kind === "locked") return line(words.locked(dayLabel));
  if (offer.kind === "not_marked") return line(words.notMarked(childName, dayLabel));
  if (offer.kind === "in_note") return line(words.inNote(dayLabel));
  if (offer.kind === "no_room") return line(words.noRoom(dayLabel));
  if (offer.kind === "is_present") return line(words.isPresent(childName, dayLabel));
  if (!where) return null;

  async function press() {
    if (pending || !where) return;
    setPending(true);
    setError(null);
    const result =
      offer.kind === "add_note"
        ? await saveAttendanceNote(school, { ...where, note: offer.note })
        : await markAttendance(school, { ...where, status: "present" });
    setPending(false);
    if (!result.ok) return setError(result.error);
    setDone(offer.kind === "add_note" ? words.added : markedLine(childName, { side, askerName }));
  }

  return (
    <div className="mt-6 flex max-w-[860px] flex-col gap-2 rounded-md border border-border bg-surface px-5 py-4">
      {done ? (
        <p role="status" className="text-[18px] leading-[1.5] text-text">
          {done}
        </p>
      ) : (
        <>
          {offer.kind === "add_note" ? (
            <p className="text-[15px] leading-[1.5] text-muted">
              {words.addsTo(dayLabel)} {words.noteWillRead(offer.note)}
            </p>
          ) : (
            <p className="text-[15px] leading-[1.5] text-muted">{words.willMark(childName, dayLabel)}</p>
          )}
          <div>
            <PrimaryButton type="button" busy={pending} onClick={() => void press()}>
              {pending ? words.working : offer.kind === "add_note" ? words.addButton : words.markPresent}
            </PrimaryButton>
          </div>
          <FormMessage error={error} />
        </>
      )}
    </div>
  );
}
