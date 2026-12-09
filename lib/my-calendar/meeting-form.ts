/**
 * Setting up a meeting or class by hand (the My calendar plan, pull request
 * 3): what the form sends, the checks it passes before add_meeting() or
 * change_meeting() (migration 20261107150000) checks them all again, the
 * invitations it can name, and its words. The checks come first here so a
 * refusal arrives in words beside its field.
 *
 * WHO MAY BE INVITED (the owner's answer (a) to question 1, 7 November
 * 2026): colleagues freely (all staff, the teachers of some Classes or of a
 * subject, or one colleague), and families exactly as a notice of the
 * person's reaches them (the whole school, some Classes, a Section, a
 * teaching group, or one child's parents). The groups come from
 * meeting_audiences(); one child is found with notice_children(); one
 * colleague from the school's staff list.
 *
 * Pure: no Supabase, no React. The form, the action, the route and the
 * tests share it.
 */

import { readClock } from "@/lib/agent/schedule";
import { addDays } from "@/lib/calendar/days";
import { isValidISODate } from "@/lib/dates";
import { isoWeekday } from "./meetings";

/** Every invitation a meeting can carry: families first, then staff. */
export const MEETING_AUDIENCES = ["school", "classes", "section", "group", "child", "staff", "staff_classes", "staff_subject", "colleague"] as const;
export type MeetingAudience = (typeof MEETING_AUDIENCES)[number];

export function isMeetingAudience(value: unknown): value is MeetingAudience {
  return typeof value === "string" && (MEETING_AUDIENCES as readonly string[]).includes(value);
}

/** The invitations that reach families; the rest reach staff. */
export function reachesFamilies(audience: MeetingAudience): boolean {
  return audience === "school" || audience === "classes" || audience === "section" || audience === "group" || audience === "child";
}

/** The limits add_meeting() holds. */
export const MEETING_LIMITS = { title: 120, note: 1000, link: 500, place: 120, minMinutes: 5, maxMinutes: 480, untilDays: 400, invites: 30 } as const;

/** The lengths the form offers, in minutes; any other is typed. */
export const MEETING_LENGTHS = [30, 45, 60, 90] as const;

/** One invitation as the form and add_meeting() take it. */
export type InviteInput = { audience: string; targets: string[] };

/** What the form sends. */
export type MeetingInput = {
  title: string;
  /** YYYY-MM-DD. */
  startsOn: string;
  /** "HH:MM", as a time field gives it, or typed ("4 pm"). */
  startsAt: string;
  /** Minutes, as typed or chosen. */
  minutes: string;
  often: "once" | "weekly";
  /** 1 Monday to 7 Sunday; only for weekly. */
  weekdays: number[];
  /** YYYY-MM-DD; only for weekly. */
  untilOn: string;
  link: string;
  place: string;
  note: string;
  invites: InviteInput[];
};

export type MeetingField = "title" | "startsOn" | "startsAt" | "minutes" | "weekdays" | "untilOn" | "link" | "place" | "note" | "invites";

/** The meeting, checked and tidied, as add_meeting() takes it. */
export type CheckedMeeting = {
  title: string;
  startsOn: string;
  startsAt: string;
  minutes: number;
  weekdays: number[];
  untilOn: string | null;
  link: string | null;
  place: string | null;
  note: string;
  invites: { audience: MeetingAudience; targets: string[] }[];
};

export type MeetingCheck = { ok: true; meeting: CheckedMeeting } | { ok: false; field: MeetingField; error: string };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A joining link as pasted, made a web address: spaces trimmed, and
 * "https://" put in front of an address typed without it
 * ("meet.google.com/abc-defg-hij"). Anything else is left as it is, for the
 * check to refuse.
 */
export function tidyLink(typed: string): string {
  const link = typed.trim();
  if (link === "") return "";
  if (/^[a-z][a-z0-9+.-]*:/i.test(link)) return link;
  return `https://${link}`;
}

/** Whether a link is one the database keeps: https, no spaces, at most 500 characters, with a host. */
export function linkOk(link: string): boolean {
  if (link.length > MEETING_LIMITS.link || !/^https:\/\/\S+$/.test(link)) return false;
  try {
    return new URL(link).hostname.includes(".");
  } catch {
    return false;
  }
}

/** The first day a weekly meeting falls on, from its first day; null when none falls before its last. */
export function firstWeeklyDay(startsOn: string, weekdays: readonly number[], untilOn: string): string | null {
  for (let d = startsOn; d <= untilOn; d = addDays(d, 1)) {
    if (weekdays.includes(isoWeekday(d))) return d;
  }
  return null;
}

/**
 * A weekly meeting's days once its first day moves: a tick that only
 * followed the old first day moves with it, so a class set up on a Sunday
 * and moved to Saturday is not left on Sundays too (#656); days ticked by
 * hand stay as they are.
 */
export function daysAfterMove(weekdays: readonly number[], oldDay: string, newDay: string): number[] {
  if (!isValidISODate(oldDay) || !isValidISODate(newDay)) return [...weekdays];
  return weekdays.length === 1 && weekdays[0] === isoWeekday(oldDay) ? [isoWeekday(newDay)] : [...weekdays];
}

/** The invitations, each once: targets sorted and repeats dropped, as the database keeps them. */
export function tidyInvites(invites: readonly InviteInput[]): InviteInput[] {
  const seen = new Set<string>();
  const out: InviteInput[] = [];
  for (const i of invites) {
    const targets = [...new Set(i.targets)].sort();
    const key = `${i.audience}:${targets.join(",")}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ audience: i.audience, targets });
  }
  return out;
}

/** One invitation of a kept meeting: the database's row, with its words. */
export type KeptInvite = { audience: string; targets: string[]; label: string };

/**
 * A kept meeting's invitations in parts, one for each target (and one for
 * an invitation that names none, such as all staff), so the database can be
 * asked about each by itself. `of` is the invitation's place in the list.
 */
export function inviteParts(invites: readonly KeptInvite[]): { of: number; audience: string; targets: string[] }[] {
  return invites.flatMap((i, of) =>
    i.targets.length <= 1 ? [{ of, audience: i.audience, targets: [...i.targets] }] : i.targets.map((t) => ({ of, audience: i.audience, targets: [t] })),
  );
}

/**
 * The invitations of a meeting being changed that can still be made, and
 * the words of those that cannot. `refused` answers for each part of
 * inviteParts(), in its order: true where the database refuses it today (a
 * teaching group that has closed, a Section no longer the organiser's, a
 * colleague who has left). The Change form leaves those out and says so,
 * because change_meeting() checks every invitation again and one it refuses
 * refuses the whole save, even a save that only moves the time. A Class
 * list that lost some of its Classes keeps the rest.
 */
export function invitesStanding(invites: readonly KeptInvite[], refused: readonly boolean[]): { kept: KeptInvite[]; gone: string[] } {
  const parts = inviteParts(invites);
  const kept: KeptInvite[] = [];
  const gone: string[] = [];
  invites.forEach((invite, of) => {
    const mine = parts.map((p, n) => ({ p, no: refused[n] === true })).filter((x) => x.p.of === of);
    const lost = mine.filter((x) => x.no);
    if (lost.length === 0) kept.push({ ...invite, targets: [...invite.targets] });
    else if (lost.length === mine.length) gone.push(invite.label);
    else {
      kept.push({ ...invite, targets: mine.filter((x) => !x.no).flatMap((x) => x.p.targets) });
      gone.push(MEETING_FORM_WORDS.goneSome(invite.label));
    }
  });
  return { kept, gone };
}

/**
 * The form's meeting, checked as add_meeting() will check it. `keepsStart`
 * is the first day of the meeting being changed: it may stay as it was even
 * once it has passed, and only a first day that moves must be from today.
 */
export function checkMeeting(input: MeetingInput, today: string, words: MeetingErrors, keepsStart: string | null = null): MeetingCheck {
  const no = (field: MeetingField, error: string): MeetingCheck => ({ ok: false, field, error });
  const title = input.title.trim();
  if (title === "") return no("title", words.title);
  if (title.length > MEETING_LIMITS.title) return no("title", words.titleLong);

  if (!isValidISODate(input.startsOn)) return no("startsOn", words.startsOn);
  if (input.startsOn < today && input.startsOn !== keepsStart) return no("startsOn", words.past);
  const startsAt = readClock(input.startsAt.trim());
  if (!startsAt) return no("startsAt", words.startsAt);

  const minutes = Number(input.minutes);
  if (!Number.isInteger(minutes) || minutes < MEETING_LIMITS.minMinutes || minutes > MEETING_LIMITS.maxMinutes) return no("minutes", words.minutes);

  let weekdays: number[] = [];
  let untilOn: string | null = null;
  if (input.often === "weekly") {
    weekdays = [...new Set(input.weekdays)].filter((d) => Number.isInteger(d) && d >= 1 && d <= 7).sort((a, b) => a - b);
    if (weekdays.length === 0) return no("weekdays", words.weekdays);
    if (!isValidISODate(input.untilOn)) return no("untilOn", words.untilOn);
    if (input.untilOn < input.startsOn) return no("untilOn", words.untilBefore);
    if (input.untilOn > addDays(input.startsOn, MEETING_LIMITS.untilDays)) return no("untilOn", words.untilFar);
    if (!firstWeeklyDay(input.startsOn, weekdays, input.untilOn)) return no("weekdays", words.noDays);
    untilOn = input.untilOn;
  }

  const link = tidyLink(input.link);
  if (link !== "" && !linkOk(link)) return no("link", words.link);
  const place = input.place.trim();
  if (place.length > MEETING_LIMITS.place) return no("place", words.placeLong);
  const note = input.note.trim();
  if (note.length > MEETING_LIMITS.note) return no("note", words.noteLong);

  const invites = tidyInvites(input.invites);
  if (invites.length === 0) return no("invites", words.nobody);
  if (invites.length > MEETING_LIMITS.invites) return no("invites", words.tooMany);
  const checked: CheckedMeeting["invites"] = [];
  for (const i of invites) {
    if (!isMeetingAudience(i.audience) || !i.targets.every((t) => UUID_RE.test(t))) return no("invites", words.invites);
    const n = i.targets.length;
    const fits = i.audience === "school" || i.audience === "staff" ? n === 0 : i.audience === "classes" || i.audience === "staff_classes" ? n > 0 : n === 1;
    if (!fits) return no("invites", words.invites);
    checked.push({ audience: i.audience, targets: i.targets });
  }

  return {
    ok: true,
    meeting: { title, startsOn: input.startsOn, startsAt, minutes, weekdays, untilOn, link: link || null, place: place || null, note, invites: checked },
  };
}

/** Invitations sent as JSON (the reach route's address), when they are a list of {audience, targets} the form could have sent; null otherwise. */
export function readInvites(raw: string | null): { audience: string; targets: string[] }[] | null {
  if (!raw || raw.length > 8000) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!Array.isArray(parsed) || parsed.length === 0 || parsed.length > MEETING_LIMITS.invites) return null;
  const out: { audience: string; targets: string[] }[] = [];
  for (const i of parsed) {
    if (!i || typeof i !== "object") return null;
    const { audience, targets } = i as { audience?: unknown; targets?: unknown };
    if (!isMeetingAudience(audience) || !Array.isArray(targets) || targets.length > 100) return null;
    if (!targets.every((t) => typeof t === "string" && UUID_RE.test(t))) return null;
    out.push({ audience, targets: targets as string[] });
  }
  return out;
}

/** The refusals the form, the action and the database can give, in words. */
export type MeetingErrors = typeof MEETING_FORM_WORDS.errors;

export const MEETING_FORM_WORDS = {
  newTitle: "New meeting or class",
  changeTitle: (title: string) => `Change ${title}`,
  back: "Calendar",
  intro:
    "An online meeting or class with a joining link, or one in a room, held once or every week. Everyone you invite sees it on their calendar, with Join.",
  changeIntro: "Change anything and save. Everyone invited sees the new times at once.",
  whatWhen: "What and when",
  name: "Name",
  nameHint: "Such as Olympiad Maths class, or Meeting with Aarav's parents.",
  firstDay: "First day",
  day: "Day",
  starts: "Starts",
  length: "How long",
  lengthOther: "Another length",
  lengthTyped: "Minutes",
  lengthTypedHint: "From 5 to 480.",
  minutesWords: (n: number) => `${n} minutes`,
  often: "How often",
  once: "Once",
  weekly: "Every week on",
  daysLabel: "Days of the week",
  until: "Until",
  untilHint: (sessionEnd: string | null) => (sessionEnd ? `The last day it is held. The session ends on ${sessionEnd}.` : "The last day it is held."),
  link: "Joining link",
  linkHint: "Paste the Google Meet, Zoom or Teams link. Rahat doesn't make links.",
  linkService: (service: string, join: string) => `A ${service} link. Everyone invited sees "${join}".`,
  linkOther: 'A web link. Everyone invited sees "Join".',
  inPerson: "In person instead: add a room",
  place: "Room or place",
  placeHint: "For one held in person, such as Room 12 or the school hall.",
  placeOptional: "if it is in person",
  note: "A note for those invited",
  optional: "(if you like)",
  closedOn: (day: string, why: string) => `School is closed on ${day} (${why}). It is still held that day; you can cancel just that one later.`,
  closedDays: (n: number) => `${n} of its days fall when school is closed. They are still held; you can cancel any one of them later.`,
  who: "Who is invited",
  colleagues: "Colleagues",
  findColleague: "Find a colleague by name",
  findColleagueHint: "Colleagues who sign in to Rahat.",
  noColleague: "No colleague by that name.",
  remove: (name: string) => `Remove ${name}`,
  staffGroups: "Staff groups",
  allStaff: "All staff",
  staffClasses: "Teachers of a Class",
  staffSubject: "Teachers of a subject",
  families: "Families",
  familiesNote: "Children join through their parent's Rahat. Each family sees it on their calendar, with Join.",
  wholeSchool: "Parents of the whole school",
  classes: "Parents of a Class",
  sections: "Parents of a Section",
  groups: "Parents of a teaching group",
  oneChild: "One child's parents",
  findChild: "Find a child by name or admission number",
  findChildHint: "Children whose parents you may send a notice to.",
  findNone: "No child by that name within your reach.",
  findMore: "More children match. Type more of the name.",
  shownOf: (shown: number, all: number) => `${shown} of ${all} chosen`,
  /** Above the choices of a meeting being changed: what it invited that can no longer be invited. */
  gone: (labels: readonly string[]) =>
    `No longer invited: ${labels.join("; ")}. What has closed or left, or is no longer within your reach, can't be invited, so saving leaves ${labels.length === 1 ? "it" : "them"} out.`,
  goneSome: (label: string) => `some of ${label}`,
  reachChecking: "Counting who it reaches…",
  reachNobody: "Choose who is invited.",
  reachFailed: "Couldn't count who it reaches just now.",
  reaches: (families: number, colleagues: number) => {
    const parts = [families > 0 ? (families === 1 ? "1 family" : `${families} families`) : null, colleagues > 0 ? (colleagues === 1 ? "1 colleague" : `${colleagues} colleagues`) : null].filter(Boolean);
    return parts.length > 0 ? `Reaches ${parts.join(" and ")}.` : "It reaches nobody today.";
  },
  offRahat: (n: number) => (n === 1 ? "1 family has no parent on Rahat yet." : `${n} families have no parent on Rahat yet.`),
  add: (families: number, colleagues: number) => {
    const parts = [families > 0 ? (families === 1 ? "1 family" : `${families} families`) : null, colleagues > 0 ? (colleagues === 1 ? "1 colleague" : `${colleagues} colleagues`) : null].filter(Boolean);
    return parts.length > 0 ? `Add and invite ${parts.join(" and ")}` : "Add";
  },
  adding: "Adding…",
  save: "Save changes",
  saving: "Saving…",
  cancel: "Cancel",
  errors: {
    title: "Give it a name.",
    titleLong: `A name holds up to ${MEETING_LIMITS.title} characters.`,
    startsOn: "Choose the day.",
    past: "That day has passed. Choose today or a later day.",
    startsAt: "Give the start time, such as 4:00 pm.",
    minutes: "A meeting lasts from 5 minutes to 8 hours.",
    weekdays: "Choose at least one day of the week.",
    untilOn: "Choose the last day it is held.",
    untilBefore: "The last day comes after the first.",
    untilFar: `A weekly one runs for up to ${MEETING_LIMITS.untilDays} days. Choose an earlier last day.`,
    noDays: "None of those days falls between the first day and the last.",
    link: "That isn't a joining link. Paste the whole address, starting with https://.",
    placeLong: `A place holds up to ${MEETING_LIMITS.place} characters.`,
    noteLong: `A note holds up to ${MEETING_LIMITS.note} characters.`,
    nobody: "Invite someone: a colleague, a staff group or families.",
    tooMany: `A meeting invites up to ${MEETING_LIMITS.invites} groups or people. Choose a larger group, such as a Class, instead.`,
    invites: "Choose who is invited again.",
    outOfReach: "One of those you chose is no longer within your reach. Choose who is invited again.",
    notStaff: "Only the school's staff set up meetings and classes.",
    signIn: "Sign in again to continue.",
    notYours: "Only the person who set it up can change it.",
    cancelled: "It has been cancelled, so it can't be changed.",
    over: "It is over, so it can't be changed.",
    tryAgain: "Couldn't save it just now. Try again.",
  },
} as const;
