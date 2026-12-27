/**
 * Writing a notice (docs/build-plan.md, decision 6; the owner's answers of 29
 * October 2026): the audiences a member of staff may choose, the checks a
 * notice passes before it is sent, and the words the Notices pages say.
 *
 * WHO A NOTICE GOES TO is always a group Rahat records, never a typed list.
 * The database answers which groups a person may write to
 * (notice_audiences(), migration 20261029180000): the parents of the whole
 * school, of some Classes, of a Section or of a teaching group by the tick
 * "Send notices to parents" and its reach; of a house, club or team
 * (migration 20261223095000); one child's parents, found by name; and the
 * staff along the 19 October 2026 lines. This file only puts
 * them in order and in words. send_notice() checks every one again.
 *
 * Pure: no Supabase, no React. The form, the action, the routes and the tests
 * share it.
 */

import { istDayOf } from "@/lib/admissions/status-view";
import { addDays } from "@/lib/attendance/register";
import { dayInWords } from "@/lib/school/dates";
import { markTime } from "@/lib/waiting/child-attendance";
import type { NoticeLevel } from "@/lib/notices/level";
import type { Terms } from "@/lib/terms";

/** Every audience, in the order the form offers them: parents first, then staff. */
export const NOTICE_AUDIENCES = [
  "school",
  "classes",
  "section",
  "group",
  "student_group",
  "child",
  "staff",
  "staff_classes",
  "staff_subject",
  "staff_department",
] as const;

export type NoticeAudience = (typeof NOTICE_AUDIENCES)[number];

export function isNoticeAudience(value: unknown): value is NoticeAudience {
  return typeof value === "string" && (NOTICE_AUDIENCES as readonly string[]).includes(value);
}

/** The audiences that reach parents; the rest reach staff. */
export function reachesParents(audience: NoticeAudience): boolean {
  return (
    audience === "school" ||
    audience === "classes" ||
    audience === "section" ||
    audience === "group" ||
    audience === "student_group" ||
    audience === "child"
  );
}

/** How many targets an audience takes: none, exactly one, or one or more. */
export function targetsFor(audience: NoticeAudience): "none" | "one" | "many" {
  if (audience === "school" || audience === "staff") return "none";
  if (audience === "classes" || audience === "staff_classes") return "many";
  return "one";
}

/** The limits send_notice() holds (migration 20261029180000). */
export const NOTICE_LIMITS = { title: 120, body: 5000, leadDays: 60 } as const;

/** One row of notice_audiences(): an audience, its target, its words and its place in the school's order. */
export type AudienceRow = { audience: string; target_id: string | null; label: string; sort_order: number };

/** One kind of audience the form offers, with its choices in the school's order. */
export type AudienceKind = { audience: NoticeAudience; options: { id: string; label: string }[] };

/**
 * The kinds of audience a person may choose, in the form's order, from what
 * notice_audiences() offered them. "One child's parents" is offered to
 * whoever holds "Send notices to parents": the form finds the child, and
 * send_notice() checks the child is within their reach.
 */
export function audienceKinds(rows: readonly AudienceRow[], findsChild: boolean): AudienceKind[] {
  const kinds: AudienceKind[] = [];
  for (const audience of NOTICE_AUDIENCES) {
    if (audience === "child") {
      if (findsChild) kinds.push({ audience, options: [] });
      continue;
    }
    const mine = rows.filter((r) => r.audience === audience);
    if (mine.length === 0) continue;
    const options = [...mine]
      .filter((r) => r.target_id !== null)
      .sort((a, b) => a.sort_order - b.sort_order || a.label.localeCompare(b.label, "en"))
      .map((r) => ({ id: r.target_id as string, label: r.label }));
    if (targetsFor(audience) !== "none" && options.length === 0) continue;
    kinds.push({ audience, options });
  }
  return kinds;
}

/**
 * Whether the person may write to this house, club or team: its own page then
 * offers "Write notice", which opens the form on it (?to=).
 */
export function mayWriteToGroup(kinds: readonly AudienceKind[], groupId: string): boolean {
  return kinds.some((k) => k.audience === "student_group" && k.options.some((o) => o.id === groupId));
}

/**
 * Whether some child is within the person's reach, so that "One child's
 * parents" is offered, from what notice_audiences() or meeting_audiences()
 * answered: the database says so itself ("child"), or offers them a Section
 * or a group of families. A house, a club or a team is no such reach:
 * send_notice() would refuse the child. A teacher can have a child within
 * reach and no group to write to: her one group is out of her reach while a
 * child in it is of a Section the school took the ability away for (#1570).
 */
export function reachesAChild(rows: readonly { audience: string }[]): boolean {
  return rows.some((r) => r.audience === "child" || r.audience === "school" || r.audience === "classes" || r.audience === "section" || r.audience === "group");
}

/**
 * The words the people reached see for whom a notice is to, as send_notice()
 * writes them ("Parents of 8-B", "Teachers of Class VI, Class VII"), from the
 * labels of the chosen targets in the school's order, or the child's name.
 */
export function audienceLabel(audience: NoticeAudience, labels: readonly string[]): string {
  const names = labels.join(", ");
  switch (audience) {
    case "school":
      return "Parents of the whole school";
    case "staff":
      return "All staff";
    case "child":
      return `${names}'s parents`;
    case "staff_classes":
      return `Teachers of ${names}`;
    case "staff_subject":
      return `${names} teachers`;
    case "staff_department":
      return names;
    default:
      return `Parents of ${names}`;
  }
}

/** What the form sends. */
export type NoticeInput = {
  audience: string;
  targets: string[];
  title: string;
  body: string;
  /** YYYY-MM-DD, or "" for none. */
  dueOn: string;
  /** "" for none. */
  leadDays: string;
  urgent: boolean;
  /**
   * "Ask for a reply": only on a notice to one child's parents. The form no
   * longer sets it ("Ask in Messages" took its place, lib/requests/notice-ask.ts);
   * a Rahat card proposed before that change may still carry it.
   */
  asksReply?: boolean;
};

export type NoticeField = "audience" | "targets" | "title" | "body" | "dueOn" | "leadDays";

/** The notice, checked and cleaned, as send_notice() takes it. */
export type CheckedNotice = {
  audience: NoticeAudience;
  targets: string[];
  title: string;
  body: string;
  dueOn: string | null;
  leadDays: number | null;
  urgent: boolean;
  asksReply: boolean;
};

/** The limit of a family's reply (reply_to_notice(), migration 20261029180000). */
export const REPLY_LIMIT = 1000;

/**
 * The last day a family may reply to a notice that asked them to: seven days
 * after it was sent, or its deadline when that is later, as reply_to_notice()
 * holds it. YYYY-MM-DD in India.
 */
export function repliesCloseOn(sentAt: string, dueOn: string | null): string {
  const week = addDays(istDayOf(sentAt), 7);
  return dueOn && dueOn > week ? dueOn : week;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Spaces at the ends removed, and runs of spaces inside a line made one: a title is one line. */
function oneLine(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

/**
 * The notice's values checked as send_notice() will check them, so a refusal
 * arrives in words beside its field. `today` is India's day, YYYY-MM-DD.
 */
export function checkNotice(
  input: NoticeInput,
  today: string,
  words: NoticeErrors,
): { ok: true; notice: CheckedNotice } | { ok: false; field: NoticeField; error: string } {
  if (!isNoticeAudience(input.audience)) return { ok: false, field: "audience", error: words.audience };
  const audience = input.audience;
  const asksReply = input.asksReply === true;
  if (asksReply && audience !== "child") return { ok: false, field: "audience", error: words.replyOnlyChild };
  const targets = Array.from(new Set((input.targets ?? []).filter((t) => typeof t === "string")));
  const shape = targetsFor(audience);
  if (targets.some((t) => !UUID.test(t))) return { ok: false, field: "targets", error: words.gone };
  if (shape === "none" && targets.length > 0) return { ok: false, field: "targets", error: words.gone };
  if (shape === "one" && targets.length !== 1) return { ok: false, field: "targets", error: words.targets(audience) };
  if (shape === "many" && targets.length === 0) return { ok: false, field: "targets", error: words.targets(audience) };

  const title = oneLine(input.title ?? "");
  if (!title) return { ok: false, field: "title", error: words.title };
  if (title.length > NOTICE_LIMITS.title) return { ok: false, field: "title", error: words.titleTooLong };
  const body = (input.body ?? "").trim();
  if (body.length > NOTICE_LIMITS.body) return { ok: false, field: "body", error: words.bodyTooLong };

  const due = (input.dueOn ?? "").trim();
  let dueOn: string | null = null;
  if (due) {
    if (!ISO_DAY.test(due) || dayInWords(due) === null) return { ok: false, field: "dueOn", error: words.dueOn };
    if (due < today) return { ok: false, field: "dueOn", error: words.duePast };
    dueOn = due;
  }
  const lead = (input.leadDays ?? "").trim();
  let leadDays: number | null = null;
  if (lead) {
    if (!dueOn) return { ok: false, field: "leadDays", error: words.leadNeedsDue };
    if (!/^\d+$/.test(lead) || Number(lead) < 1 || Number(lead) > NOTICE_LIMITS.leadDays) {
      return { ok: false, field: "leadDays", error: words.leadDays };
    }
    leadDays = Number(lead);
  }
  return { ok: true, notice: { audience, targets, title, body, dueOn, leadDays, urgent: input.urgent === true, asksReply } };
}

export type NoticeErrors = ReturnType<typeof noticesCopy>["errors"];

/** "34 families", "1 family", "12 members of staff". */
export function peopleCount(count: number, parents: boolean): string {
  const n = count.toLocaleString("en-IN");
  if (parents) return `${n} ${count === 1 ? "family" : "families"}`;
  return `${n} ${count === 1 ? "member of staff" : "members of staff"}`;
}

/** "2 of them have no parent on Rahat yet", for a notice to parents. */
function offRahat(count: number): string {
  return count === 1 ? "1 of them has no parent on Rahat yet" : `${count.toLocaleString("en-IN")} of them have no parent on Rahat yet`;
}

/** "29 October 2026 at 4:10 pm", in India's time. */
export function sentInWords(iso: string): string {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(
    new Date(iso),
  );
  const time = markTime(iso);
  const words = dayInWords(day) ?? day;
  return time ? `${words} at ${time}` : words;
}

/**
 * The words of the Notices pages. Class and Section are the school's own
 * words (lib/terms.ts).
 */
export function noticesCopy(terms: Terms) {
  return {
    title: "Notices",
    intro: "Notices you send reach the families and staff you choose, on their home page and in their bell.",
    /** In place of the line above for whoever may write to nobody any more, and still has what they sent (#1682). */
    onlyOld: "The notices you sent or took over stay here. There is nobody you can send a new one to. If that's wrong, ask the admin to update it in School set-up.",
    write: "Write notice",
    sent: {
      heading: "Notices you sent",
      none: "You haven't sent a notice yet.",
      to: (label: string) => `To ${label}`,
      replied: "Replied",
      noReplyYet: "No reply yet",
      noReply: "No reply",
    },
    /** Notices still collecting answers that a colleague who left passed to the person (L7a). */
    held: {
      heading: "Notices you took over from colleagues who left",
      intro: "You can remind the ones who haven't done it yet, or withdraw the notice, until its deadline.",
      from: (name: string) => `From ${name}`,
    },
    kinds: {
      school: "Parents of the whole school",
      classes: `Parents of some ${terms.Classes}`,
      section: `Parents of a ${terms.Section}`,
      group: "Parents of a teaching group",
      student_group: "Parents of a house, club or team",
      child: "One child's parents",
      staff: "All staff",
      staff_classes: `Teachers of some ${terms.Classes}`,
      staff_subject: "Teachers of a subject",
      staff_department: "A department",
    } satisfies Record<NoticeAudience, string>,
    groups: { parents: "Parents", staff: "Staff" },
    /** The label of the second question, once a kind is chosen. */
    which: {
      classes: `Which ${terms.Classes}?`,
      section: `Which ${terms.Section}?`,
      group: "Which teaching group?",
      student_group: "Which one?",
      child: "Which child?",
      staff_classes: `Which ${terms.Classes}?`,
      staff_subject: "Which subject?",
      staff_department: "Which department?",
    } satisfies Partial<Record<NoticeAudience, string>>,
    whichHint: {
      classes: `Choose one or more. Each of their ${terms.Sections} is included.`,
      staff_classes: `Choose one or more. Their teachers and Class teachers are included.`,
      group: "Its children's parents, not everyone in its " + terms.Sections + ".",
      student_group: "The parents of the children in it today.",
      staff_subject: "Everyone who teaches it this year.",
      staff_department: "Everyone in it today.",
    } satisfies Partial<Record<NoticeAudience, string>>,
    choose: "Choose…",
    form: {
      title: "Write a notice",
      intro: "Write it once, for everyone you choose. Once it's sent it can't be changed, only withdrawn.",
      back: "Notices",
      who: "Who is it for?",
      titleLabel: "Title",
      titleHint: 'The short line everyone sees first, such as "Science fair: bring your model by Friday".',
      bodyLabel: "The notice",
      bodyHint: "Everything they need to know.",
      optional: "Optional",
      dueLabel: "Deadline",
      dueHint: "If they need to do something by a day.",
      /** Under the deadline when everyone the notice reaches is closed that day (#985); the teacher may keep it. */
      dueClosed: (day: string, why: string, next: string | null) =>
        `School is closed on ${day} (${why}).${next ? ` The next open day is ${next}.` : ""} You can still keep this date.`,
      leadLabel: "Days needed",
      leadHint: "Their bell shows it this many days before the deadline. Leave it empty for something quick.",
      leadUnit: "days",
      urgentLabel: "Urgent",
      urgentHint: "They must know it or act on it today or tomorrow. It goes to the top of their list.",
      findLabel: "Find the child",
      findHint: "Type at least two letters of their name, or their admission number.",
      findNone: "No child within your reach matches that.",
      findMore: "Showing the first 20. Type more of the name to narrow it.",
      chosen: (name: string) => `Chosen: ${name}`,
      change: "Change",
      send: "Send",
      sending: "Sending…",
      cancel: "Cancel",
      confirm: (label: string, count: string) => `Send this to ${label}? It reaches ${count} today.`,
      confirmUncounted: (label: string) => `Send this to ${label}?`,
      confirmNote: "Once it's sent, it can't be changed. You can withdraw it.",
      sendNow: "Send now",
      notYet: "Go back",
      correcting: "This is the notice you withdrew. Correct it, then send it again.",
    },
    reach: {
      checking: "Counting who it reaches…",
      reaches: (count: number, parents: boolean) => `Reaches ${peopleCount(count, parents)} today.`,
      offRahat: (count: number) => `${offRahat(count)}, so they won't see it until they sign in.`,
      nobody: "Nobody is in this group today.",
      failed: "Couldn't count who it reaches. You can still send it.",
    },
    levels: {
      urgent: "Urgent",
      waiting: "Needs them",
      information: "For information",
    } satisfies Record<NoticeLevel, string>,
    /** Where a notice lands, by the sender's own choices (lib/notices/level.ts, levelFromSender). */
    lands: {
      urgent: 'It goes to the top of their "Waiting for you", marked Urgent, and into their bell.',
      waiting: 'It goes to their "Waiting for you", and into their bell as the deadline nears.',
      information: 'It goes to their "For your information". Add a deadline or tick Urgent if they need to act.',
    } satisfies Record<NoticeLevel, string>,
    /**
     * Under where it lands, when JEV decides the level as the notice is sent
     * (lib/notices/level.ts, decide): how the words can still move it from
     * where the sender's own choices put it.
     */
    rahatReads: {
      urgent: "Rahat also reads the words when you send it. If neither they nor the deadline show it can't wait, it lands lower instead.",
      waiting: "Rahat also reads the words when you send it, and makes it Urgent if they show it can't wait or the deadline is the next school day.",
      information: 'Rahat also reads the words when you send it. If they ask something of them, it goes to their "Waiting for you", and to the top, marked Urgent, if it can\'t wait.',
    } satisfies Record<NoticeLevel, string>,
    page: {
      to: (label: string) => `To ${label}`,
      sentBy: (name: string, when: string) => `Sent by ${name} on ${when}`,
      sentByYou: (when: string) => `Sent by you on ${when}`,
      due: (day: string) => `Deadline: ${day}`,
      dueWithLead: (day: string, lead: number) => `Deadline: ${day}, about ${lead} ${lead === 1 ? "day" : "days"} of work`,
      noText: "No text beyond the title.",
      report: "How it's going",
      sentTo: (count: number, parents: boolean) => `Sent to ${peopleCount(count, parents)}.`,
      offRahat: (count: number) => `${offRahat(count)}, so they can't see it yet.`,
      done: (count: number, total: number) => `${count.toLocaleString("en-IN")} of ${total.toLocaleString("en-IN")} done.`,
      noReadState: "Rahat doesn't show who has read a notice.",
      justSent: (count: number, parents: boolean) => `Sent to ${peopleCount(count, parents)}.`,
      withdrawn: (name: string, day: string) => `Withdrawn by ${name} on ${day}.`,
      withdrawnByYou: (day: string) => `Withdrawn by you on ${day}.`,
      withdrawnTag: "Withdrawn",
      withdraw: "Withdraw",
      withdrawAsk: "Withdraw this notice? It leaves everyone's lists, and anyone who opens it sees that it was withdrawn.",
      withdrawConfirm: "Withdraw it",
      withdrawing: "Withdrawing…",
      correct: "Withdraw & edit",
      correctAsk: "Withdraw this notice and write it again? The new one is sent as a new notice.",
      correctConfirm: "Withdraw & edit",
      keep: "Keep it",
      /** A notice that asked one child's parents for a reply (decision 6). */
      replyHeading: "Their reply",
      replied: (who: string, when: string) => `${who} replied on ${when}.`,
      noReplyYet: (day: string) => `No reply yet. Replies close on ${day}.`,
      replyClosed: (day: string) => `No reply came. Replies closed on ${day}.`,
    },

    /** A notice as someone it reached sees it, on its page. */
    received: {
      back: "Home",
      aside: "What it asks of you",
      from: (sender: string, to: string, when: string) => `From ${sender}, to ${to} · ${when}`,
      done: "Done",
      saving: "Saving…",
      doneHint: "Press Done once you've done what it asks. It then leaves your list.",
      doneOn: (day: string) => `You marked it done on ${day}.`,
      schoolWide: "This went to the parents of the whole school. It's here so you know what families were told.",
      withdrawn: (name: string, day: string) => `Withdrawn by ${name} on ${day}.`,
      withdrawnText: "Its text is no longer shown.",
      /**
       * A notice's level as the person it reached reads it: "Needs you" where
       * the sender's own page and lists say "Needs them" (`levels` above), as
       * a parent's page already says "Needs you" (Harsh, 5 December 2026,
       * audit F-284, follow-up card Q9; #1220). Urgent and "For information"
       * read the same on both sides.
       */
      levels: {
        urgent: "Urgent",
        waiting: "Needs you",
        information: "For information",
      } satisfies Record<NoticeLevel, string>,
    },
    /** "What's happening in school" on the staff home (Q2, the owner, 29 October 2026). */
    news: {
      heading: "What's happening in school",
      hide: "Hide",
      hideLabel: "Hide What's happening in school",
      // button-words-allow: beside "Hide", a bare "Show" would not say what comes back; the section keeps its own name.
      show: "Show what's happening",
      saving: "Saving…",
      /** A quiet section, for a screen reader; what is seen is the tick and `quiet`. */
      none: "Nothing new in school.",
      quiet: "Nothing new",
      read: "Read notice",
    },
    errors: {
      audience: "Choose who it's for.",
      targets: (audience: NoticeAudience) =>
        audience === "child"
          ? "Find the child whose parents it's for."
          : audience === "classes" || audience === "staff_classes"
            ? `Choose at least one ${terms.Class}.`
            : audience === "staff_subject"
              ? "Choose the subject."
              : audience === "staff_department"
                ? "Choose the department."
                : audience === "group"
                  ? "Choose the teaching group."
                  : audience === "student_group"
                    ? "Choose the house, club or team."
                    : `Choose the ${terms.Section}.`,
      gone: "That group isn't one you can write to any more. Reload the page and choose again.",
      title: "Give it a title.",
      titleTooLong: `Keep the title to ${NOTICE_LIMITS.title} characters.`,
      bodyTooLong: `A notice can be up to ${NOTICE_LIMITS.body.toLocaleString("en-IN")} characters.`,
      dueOn: "Enter the deadline as a day, such as 14 November 2026.",
      duePast: "The deadline can't be before today.",
      leadNeedsDue: "Set a deadline first.",
      leadDays: `Enter a number of days from 1 to ${NOTICE_LIMITS.leadDays}.`,
      replyOnlyChild: "Only a notice to one child's parents can ask for a reply.",
      nobody: "Nobody is in that group today, so there's no one to send it to.",
      notStaff: "Only the school's staff send notices.",
      signIn: "Your sign-in has ended. Sign in again, then send it.",
      tryAgain: "Couldn't reach Rahat just now. Try again.",
      couldntSend: "Couldn't send it just now. Try again.",
      notYours: "Only the person who sent a notice can withdraw it.",
      alreadyWithdrawn: "This notice was already withdrawn.",
      couldntWithdraw: "Couldn't withdraw it just now. Try again.",
      couldntMark: "Couldn't save that just now. Try again.",
      signInMark: "Your sign-in has ended. Sign in again, then try it.",
      notStaffHere: "This isn't a school you work at.",
    },
  };
}
