/**
 * Meetings and classes from the Rahat bar (the My calendar plan, pull
 * request 6): "Set up an Olympiad class every Saturday at 4 pm for the
 * Olympiad Maths group, link meet.google.com/abc-defg-hij" becomes a card,
 * "Add to calendar", that reads its name, when it is held and how often, the
 * joining link or the room, whom it invites and how many that reaches today
 * ("Reaches 12 families"), and anything Rahat noticed about its days (a day
 * the school is closed, another meeting of the person's at the same time).
 * Once approved it is added by the calendar's own action, as pressing "Add
 * and invite 12 families" on the New meeting or class page would add it
 * (app/actions/meetings.ts, add_meeting()), and everyone invited sees it on
 * their calendar at once, in For your information and the bell.
 *
 * Because it reaches other people at once, it waits for Approve, like a
 * notice, and cannot be undone: the card says so before the tap, and the
 * person cancels it instead, on their calendar or by asking Rahat
 * (the plan, "The Rahat bar"; the owner's answers of 7 November 2026).
 * Cancelling is its own card, "Cancel a meeting": one day ("Cancel Sat 14
 * Nov only") or every day still to come. Everyone invited is told, and a
 * cancelled day cannot be put back, so it cannot be undone either.
 *
 * Who may be invited is the database's answer, as on the form: colleagues
 * freely, families exactly as a notice of the person's reaches them (the
 * owner's answer (a) to question 1). The joining link is the one the person
 * pastes (answer (a) to question 2); Rahat makes none.
 *
 * Pure, so the card in the browser draws and checks an edit with the same
 * rule the server checks it with (./meetings-run.ts holds the server's
 * half).
 */

import { z } from "zod";
import { addDays } from "@/lib/calendar/days";
import { joinNames } from "@/lib/notices/parent-items";
import { linkOk, MEETING_AUDIENCES, MEETING_FORM_WORDS, MEETING_LIMITS, tidyLink } from "@/lib/my-calendar/meeting-form";
import { linkService, repeatWords, timesWords, weekdaysWords } from "@/lib/my-calendar/meetings";
import { clockWords, dateWords, readClock } from "../schedule";
import type { ChangeField, ChangeSpec } from "./spec";

export const ADD_MEETING_TOOL = "add_to_calendar";
export const CANCEL_MEETING_TOOL = "cancel_meeting";

/** The days of the week a weekly meeting can fall on, Monday first, as Edit's tick boxes name them. */
export const MEET_DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"] as const;
export type MeetDay = (typeof MEET_DAYS)[number];

const DAY_LABEL: Record<MeetDay, string> = {
  monday: "Monday",
  tuesday: "Tuesday",
  wednesday: "Wednesday",
  thursday: "Thursday",
  friday: "Friday",
  saturday: "Saturday",
  sunday: "Sunday",
};

/** A day of the week as add_meeting() numbers it, 1 Monday to 7 Sunday. */
export const dayNumber = (d: MeetDay) => MEET_DAYS.indexOf(d) + 1;

const Days = z.object(Object.fromEntries(MEET_DAYS.map((d) => [d, z.boolean()])) as Record<MeetDay, z.ZodBoolean>);
export type MeetDays = z.infer<typeof Days>;

/** The ticked days as add_meeting() takes them, 1 Monday to 7 Sunday. */
export function weekdaysFrom(days: MeetDays | null): number[] {
  return days === null ? [] : MEET_DAYS.filter((d) => days[d]).map(dayNumber);
}

/** The days of the week as Edit's tick boxes hold them. */
export function daysFrom(weekdays: readonly number[]): MeetDays {
  return Object.fromEntries(MEET_DAYS.map((d) => [d, weekdays.includes(dayNumber(d))])) as MeetDays;
}

/** One invitation, as add_meeting() takes it, with the words the card shows ("Parents of 4-A", "Rakesh Rao"). */
export const MeetingInvite = z.object({
  audience: z.enum(MEETING_AUDIENCES),
  targets: z.array(z.guid()).max(100),
  label: z.string().trim().min(1).max(300),
});
export type MeetingInvite = z.infer<typeof MeetingInvite>;

const Count = z.number().int().min(0);

export const AddMeeting = z
  .object({
    title: z
      .string()
      .trim()
      .min(1)
      .max(MEETING_LIMITS.title)
      .regex(/^[^\r\n]*$/, "one line"),
    /** Its first day, YYYY-MM-DD in India. */
    startsOn: z.iso.date(),
    /** Its start as the person reads it ("4 pm"); Edit takes any way of writing one ("16:00", "4.30pm"). */
    at: z
      .string()
      .trim()
      .min(1)
      .max(20)
      .refine((s) => readClock(s) !== null, "A time of day, such as 4 pm or 7:30 am."),
    minutes: z.number().int().min(MEETING_LIMITS.minMinutes).max(MEETING_LIMITS.maxMinutes),
    /** The days of a weekly one; null for one held once. */
    days: Days.nullable(),
    /** A weekly one's last day; null for one held once. */
    untilOn: z.iso.date().nullable(),
    /** The joining link as pasted; "https://" is put in front when it was left off. */
    link: z
      .string()
      .trim()
      .min(1)
      .max(MEETING_LIMITS.link)
      .nullable()
      .refine((l) => l === null || linkOk(tidyLink(l)), "A joining link starting with https://."),
    place: z.string().trim().min(1).max(MEETING_LIMITS.place).nullable(),
    note: z.string().trim().max(MEETING_LIMITS.note),
    invites: z.array(MeetingInvite).min(1).max(MEETING_LIMITS.invites),
    /** How many it reached when Rahat proposed the card. */
    reaches: z.object({ families: Count, colleagues: Count, noSignIn: Count }),
    /**
     * What Rahat noticed about its days when it proposed the card (a day the
     * school is closed, another meeting at the same time), for the times it
     * had then: shown only while Edit leaves those times as they were.
     */
    noticed: z.object({ when: z.string().max(200), lines: z.array(z.string().max(300)).max(4) }).nullable(),
  })
  .refine((p) => (p.days === null) === (p.untilOn === null), "A weekly one has its days and a last day; one held once has neither.")
  .refine((p) => p.days === null || MEET_DAYS.some((d) => p.days![d]), "At least one day of the week.")
  .refine((p) => p.untilOn === null || (p.untilOn >= p.startsOn && p.untilOn <= addDays(p.startsOn, MEETING_LIMITS.untilDays)), "The last day comes after the first, within 400 days.");
export type AddMeeting = z.infer<typeof AddMeeting>;

/** The times a proposal is for, so what Rahat noticed about them shows only while they stand. */
export function whenKey(p: Pick<AddMeeting, "startsOn" | "at" | "minutes" | "days" | "untilOn">): string {
  return [p.startsOn, readClock(p.at) ?? p.at, p.minutes, weekdaysFrom(p.days).join(""), p.untilOn ?? ""].join("|");
}

/** "Every Saturday, 4 pm to 5 pm, from Saturday, 14 November 2026 until Saturday, 27 March 2027", or "Thursday, 12 November 2026, 4 pm to 5 pm". */
export function meetingWhenLine(p: Pick<AddMeeting, "startsOn" | "at" | "minutes" | "days" | "untilOn">): string {
  const clock = readClock(p.at) ?? "00:00";
  const times = timesWords(clock, p.minutes);
  const weekdays = weekdaysFrom(p.days);
  if (weekdays.length === 0 || p.untilOn === null) return `${dateWords(p.startsOn)}, ${times}`;
  return `Every ${weekdaysWords(weekdays)}, ${times}, from ${dateWords(p.startsOn)} until ${dateWords(p.untilOn)}`;
}

/** "Join on Google Meet: https://meet.google.com/…", "In Room 12", both, or that there is neither yet. */
function whereLines(p: Pick<AddMeeting, "link" | "place">): string[] {
  const out: string[] = [];
  if (p.link) {
    const link = tidyLink(p.link);
    const service = linkService(link);
    out.push(service ? `Join on ${service}: ${link}` : `Join: ${link}`);
  }
  if (p.place) out.push(`In ${p.place}`);
  return out.length > 0 ? out : [MEETING_CARD_WORDS.nowhere];
}

const plural = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n} ${many}`);

/** "12 families and 1 colleague". */
export function reachWords(r: Pick<AddMeeting["reaches"], "families" | "colleagues">): string {
  return [r.families > 0 ? plural(r.families, "family", "families") : null, r.colleagues > 0 ? plural(r.colleagues, "colleague", "colleagues") : null].filter(Boolean).join(" and ");
}

export const MEETING_CARD_WORDS = {
  nowhere: "No joining link or room yet. Edit to add one.",
  invites: (labels: readonly string[], reach: string) => `Invites ${joinNames([...labels])}: reaches ${reach}`,
  cannotUndo: "Everyone invited sees it on their calendar at once, so it can't be undone. You can cancel it later.",
  cancelCannotUndo: "Everyone invited is told at once, and a cancelled day can't be put back.",
  told: "Everyone invited is told in For your information",
} as const;

const addFields = (p: AddMeeting): readonly ChangeField[] => [
  { key: "title", label: MEETING_FORM_WORDS.name, kind: "text", hint: MEETING_FORM_WORDS.nameHint },
  { key: "startsOn", label: p.days === null ? MEETING_FORM_WORDS.day : MEETING_FORM_WORDS.firstDay, kind: "date" },
  { key: "at", label: MEETING_FORM_WORDS.starts, kind: "text", hint: "A time of day, such as 4 pm or 7:30 am." },
  { key: "minutes", label: "How long, in minutes", kind: "number", hint: MEETING_FORM_WORDS.lengthTypedHint },
  ...(p.days !== null
    ? [
        ...MEET_DAYS.map((d): ChangeField => ({ key: `days.${d}`, label: DAY_LABEL[d], kind: "check" })),
        { key: "untilOn", label: MEETING_FORM_WORDS.until, kind: "date", hint: "The last day it is held." } satisfies ChangeField,
      ]
    : []),
  { key: "link", label: MEETING_FORM_WORDS.link, kind: "text", optional: true, hint: MEETING_FORM_WORDS.linkHint },
  { key: "place", label: MEETING_FORM_WORDS.place, kind: "text", optional: true, hint: MEETING_FORM_WORDS.placeHint },
  { key: "note", label: MEETING_FORM_WORDS.note, kind: "long", hint: "Leave it empty for none." },
];

export const addMeetingChange: ChangeSpec<AddMeeting> = {
  tool: ADD_MEETING_TOOL,
  title: "Add to calendar",
  schema: AddMeeting,
  lines: (p) => [
    `"${p.title}"`,
    meetingWhenLine(p),
    ...whereLines(p),
    ...(p.note ? [p.note] : []),
    MEETING_CARD_WORDS.invites(
      p.invites.map((i) => i.label),
      reachWords(p.reaches) || "nobody today",
    ),
    ...(p.reaches.noSignIn > 0 ? [MEETING_FORM_WORDS.offRahat(p.reaches.noSignIn)] : []),
    ...(p.noticed && p.noticed.when === whenKey(p) ? p.noticed.lines : []),
  ],
  fields: addFields,
  // The form's own button, "Add and invite 12 families": the card is the
  // add, and everyone invited sees it at once.
  approve: {
    label: (p) => MEETING_FORM_WORDS.add(p.reaches.families, p.reaches.colleagues),
    cannotUndo: MEETING_CARD_WORDS.cannotUndo,
  },
};

/** Cancel one of the person's own meetings or classes: one day, or every day still to come. */
export const CancelMeeting = z.object({
  meetingId: z.guid(),
  title: z.string().min(1).max(200),
  /** The one day cancelled, YYYY-MM-DD; null for every day still to come. */
  on: z.iso.date().nullable(),
  /** When it is held, in words, as the card shows it: "Saturday, 14 November 2026, 4 pm to 5 pm", or "Every Saturday until …". */
  when: z.string().min(1).max(300),
});
export type CancelMeeting = z.infer<typeof CancelMeeting>;

export const cancelMeetingChange: ChangeSpec<CancelMeeting> = {
  tool: CANCEL_MEETING_TOOL,
  title: "Cancel a meeting",
  schema: CancelMeeting,
  lines: (p) => [`"${p.title}"`, p.on ? `Only ${p.when}` : `Every day still to come: ${p.when.charAt(0).toLowerCase()}${p.when.slice(1)}`, MEETING_CARD_WORDS.told],
  fields: [],
  approve: {
    label: (p) => (p.on ? "Cancel this day" : "Cancel all of it"),
    cannotUndo: MEETING_CARD_WORDS.cancelCannotUndo,
  },
};

/** When a meeting is held, for a card that cancels it: one day, or how often. */
export function cancelWhen(m: { startsOn: string; startsAt: string; minutes: number; weekdays: number[]; untilOn: string | null }, on: string | null): string {
  if (on !== null) return `${dateWords(on)}, ${timesWords(m.startsAt, m.minutes)}`;
  return `${repeatWords(m)}, ${timesWords(m.startsAt, m.minutes)}`;
}

const shortTitle = (title: string) => (title.length <= 150 ? title : `${title.slice(0, 149)}…`);

/** The line "What Rahat did for you" keeps for each (`rahat_steps.summary`, at most 300 characters). */
export const meetingSummary = {
  added: (p: Pick<AddMeeting, "title" | "startsOn" | "at" | "minutes" | "days" | "untilOn" | "reaches">) => {
    const reach = reachWords(p.reaches);
    const weekly = weekdaysFrom(p.days).length > 0;
    const when = weekly ? `every ${weekdaysWords(weekdaysFrom(p.days))} at ${clockWords(readClock(p.at) ?? "00:00")}` : `${dateWords(p.startsOn)} at ${clockWords(readClock(p.at) ?? "00:00")}`;
    return `Added ${shortTitle(p.title)} to your calendar, ${when}${reach ? `, inviting ${reach}` : ""}`.slice(0, 300);
  },
  cancelled: (p: Pick<CancelMeeting, "title" | "on">) => (p.on ? `Cancelled ${shortTitle(p.title)} on ${dateWords(p.on)}` : `Cancelled ${shortTitle(p.title)}`).slice(0, 300),
};

export const MEETING_CHANGES = [addMeetingChange, cancelMeetingChange] as const;
