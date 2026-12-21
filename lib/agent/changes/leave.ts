/**
 * "Apply for leave" from the Rahat bar (docs/leave.md, "From the Rahat bar";
 * the owner's leave decisions of 17 November 2026): a member of staff asks
 * Rahat for leave on some days, and Rahat proposes the application the Leave
 * page's Apply sends. A later day in "I can't come" is leave too, as on the
 * home page, so Rahat proposes this card for it (../tools/cover.ts).
 *
 * The card names the kind of leave, the days, how many days it counts, what
 * the person has left of that kind in its leave year, and who decides it.
 * Edit changes only the note for whoever approves it: another kind or other
 * days is another question to Rahat, so the count on the card always matches
 * the days on it.
 *
 * Only ever the person asking: the card carries no staff id, and the server
 * half (./leave-run.ts) applies as the signed-in person, by their own staff
 * row, exactly as Apply does. The database checks every rule again.
 *
 * Pure, so the card in the browser draws and checks an edit with the same
 * rule the server checks it with.
 */

import { z } from "zod";
import { LEAVE_COPY } from "@/app/[school]/leave/copy";
import { FIELD_LIMITS } from "@/lib/text-input";
import { dateWords } from "../schedule";
import type { ChangeField, ChangeSpec } from "./spec";

export const APPLY_LEAVE_TOOL = "apply_for_leave";

const A = LEAVE_COPY.apply;

export const ApplyForLeave = z
  .object({
    typeId: z.guid(),
    /** The kind's name, as the school calls it: "Casual leave". */
    typeName: z.string().trim().min(1).max(80),
    startsOn: z.iso.date(),
    endsOn: z.iso.date(),
    /** The first or the second half of one day, or null for whole days. */
    half: z.enum(["first", "second"]).nullable(),
    /** Seen only by whoever approves it, the principal and the admin. */
    note: z.string().trim().max(FIELD_LIMITS.leaveNote).nullable(),
    /** When, as the card says it: "Friday, 20 November 2026 to Saturday, 21 November 2026". */
    when: z.string().trim().min(1).max(300),
    /** What it counts, in words: "2 school days", "Half a school day", "84 days". */
    counts: z.string().trim().min(1).max(120),
    /** What the person has of that kind in its leave year, in words, with what this would leave; null when nothing is counted. */
    balance: z.string().trim().min(1).max(300).nullable(),
    /**
     * The principal's own: apply_leave() approves it as they apply when
     * nobody approves their leave, so the card says so rather than promising
     * an answer to come.
     */
    principal: z.boolean().optional(),
    /** A training or workshop she chose herself: her approver decides whether it is paid leave or unpaid leave (F-178). */
    training: z.boolean().optional(),
  })
  .refine((p) => p.startsOn <= p.endsOn && (p.half === null || p.startsOn === p.endsOn), "Half a day is for one day only.");
export type ApplyForLeave = z.infer<typeof ApplyForLeave>;

export const LEAVE_CARD_WORDS = {
  title: "Apply for leave",
  kind: (name: string) => `Kind: ${name}`,
  counts: (words: string) => `It counts ${words}.`,
  note: (note: string) => `Note for whoever approves it: ${note}`,
  decides: "It goes to whoever approves your leave, and you'll see their answer on your Leave page.",
  decidesPrincipal: "If someone approves your leave, it goes to them and you'll see their answer on your Leave page. If nobody does, it is approved as you apply.",
  training: "A training you chose: whoever approves your leave decides whether it is paid leave or unpaid leave.",
  colleagues: "Colleagues see only that you're away and when, never the kind or the note.",
} as const;

/** When a leave is, in a card's line: "Friday, 20 November 2026", "…, first half", "… to Saturday, 21 November 2026". */
export function leaveWhen(startsOn: string, endsOn: string, half: "first" | "second" | null): string {
  if (startsOn !== endsOn) return `${dateWords(startsOn)} to ${dateWords(endsOn)}`;
  if (half === "first") return `${dateWords(startsOn)}, first half`;
  if (half === "second") return `${dateWords(startsOn)}, second half`;
  return `${dateWords(startsOn)}, the whole day`;
}

const FIELDS: readonly ChangeField[] = [{ key: "note", label: A.note, kind: "long", optional: true, hint: A.noteHint }];

export const applyLeaveChange: ChangeSpec<ApplyForLeave> = {
  tool: APPLY_LEAVE_TOOL,
  title: LEAVE_CARD_WORDS.title,
  schema: ApplyForLeave,
  lines: (p) => [
    p.when,
    LEAVE_CARD_WORDS.kind(p.typeName),
    LEAVE_CARD_WORDS.counts(p.counts),
    ...(p.balance ? [p.balance] : []),
    ...(p.note ? [LEAVE_CARD_WORDS.note(p.note)] : []),
    ...(p.training ? [LEAVE_CARD_WORDS.training] : []),
    p.principal ? LEAVE_CARD_WORDS.decidesPrincipal : LEAVE_CARD_WORDS.decides,
    LEAVE_CARD_WORDS.colleagues,
  ],
  fields: FIELDS,
};

/** The line "What Rahat did for you" keeps for it (`rahat_steps.summary`, at most 300 characters). */
export function leaveSummary(p: Pick<ApplyForLeave, "typeName" | "when">, approved: boolean | undefined): string {
  const line = `${approved ? "Leave approved" : "Applied for leave"}: ${p.typeName}, ${p.when}`;
  return line.length <= 300 ? line : `${line.slice(0, 299).trimEnd()}…`;
}
