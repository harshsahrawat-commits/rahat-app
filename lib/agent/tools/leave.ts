/**
 * Leave, from the Rahat bar (docs/leave.md, "From the Rahat bar"; the
 * owner's leave decisions of 17 November 2026):
 *
 *   - my_leave: "How many casual leaves do I have left?" The person's own
 *     days left of each kind in this leave year, and their leave still to
 *     come, as their Leave page shows them;
 *   - who_is_on_leave: "Who is on leave this week?" The school's staff on
 *     approved leave between two days, names and dates only (decision A(a):
 *     never the kind of leave or the note), as the home page's news says it;
 *   - apply_for_leave: "Apply for leave on 20 and 21 November." A card with
 *     the application the Leave page's Apply sends (../changes/leave.ts);
 *     nothing is sent until they press Approve. A later day in "I can't
 *     come" is leave too, and comes here (./cover.ts).
 *
 * Only ever the person's own leave and days: the reads name their own staff
 * row in this school, never the database's row rule alone, which lets the
 * principal and the admin read everyone's (app/[school]/leave/read.ts). The
 * admin's account takes no leave. Who is on leave is staff_on_leave()'s
 * answer, which gives every member of staff names and dates only. Every
 * read runs under the person's own sign-in, and the database checks every
 * rule again when the card is approved.
 *
 * The reads are handed in, so the tests run without a database.
 */

import { z } from "zod";
import { joinHalves, type OnLeaveRow } from "@/app/[school]/leave-news";
import { coverCopy } from "@/app/[school]/cover/copy";
import { LEAVE_COPY } from "@/app/[school]/leave/copy";
import { balanceFrom, readLeaveKinds, readMyLeaveNow, type LeaveKind, type MyLeaveNow } from "@/app/[school]/leave/read";
import { addDays, daysBetween } from "@/lib/calendar/days";
import { applyWindow, balanceInWords, datesInWords, dayInWords, leaveStatus, waitingInWords, type LeaveBalance } from "@/lib/leave/view";
import { daysInWords } from "@/lib/leave/words";
import { readData } from "@/lib/supabase/read-guard";
import { DEFAULT_TERMS } from "@/lib/terms";
import { FIELD_LIMITS } from "@/lib/text-input";
import { CARD_WAITING } from "../cards";
import { REPORT_ABSENCE_TOOL } from "../changes/cover";
import { APPLY_LEAVE_TOOL, ApplyForLeave, applyLeaveChange, leaveWhen } from "../changes/leave";
import type { StaffToolContext } from "./context";
import type { AnyRahatTool, PageLink, RahatTool } from "./shape";

/** The most days one "who is on leave" read covers after its first (staff_on_leave() answers at most 63 days). */
export const ON_LEAVE_SPAN = 62;
/** The days "who is on leave" covers when no last day is named: the first and the next six, a week. */
const WEEK = 6;
/** The longest a leave may last after its first day (apply_leave()). */
const LONGEST = 365;

/** The person's own days of one kind in the leave year of a day, and whether that kind is paid. */
export type KindBalance = { balance: LeaveBalance; paid: boolean };

export type LeaveToolReads = {
  /** The person's own staff row at the school (its id, and whether they are its principal), or null when they have none there. */
  me(ctx: StaffToolContext): Promise<{ id: string; principal: boolean } | null>;
  /**
   * Whether an absence of theirs not taken back covers any of these days.
   * Asked only for the principal, whose own leave apply_leave() may approve
   * as they apply, and then refuses such days (leave_already_away).
   */
  away(ctx: StaffToolContext, staffId: string, from: string, to: string): Promise<boolean>;
  /** Their days left and their leave still to come (readMyLeaveNow()). */
  mine(ctx: StaffToolContext, staffId: string): Promise<MyLeaveNow>;
  /** The kinds of leave the school offers today, with the days each counts. */
  kinds(ctx: StaffToolContext): Promise<LeaveKind[]>;
  /** How many days a leave between two days would count (leave_days()). */
  days(ctx: StaffToolContext, counts: LeaveKind["counts"], from: string, to: string, half: "first" | "second" | null): Promise<number>;
  /** Their days of one kind in the leave year of a day (leave_balances()), or null when that kind is not listed. */
  balance(ctx: StaffToolContext, staffId: string, typeId: string, day: string): Promise<KindBalance | null>;
  /** The school's staff on approved leave between two days, at most 63 (staff_on_leave()). */
  onLeave(ctx: StaffToolContext, from: string, to: string): Promise<OnLeaveRow[]>;
};

export const REAL_LEAVE_TOOL_READS: LeaveToolReads = {
  async me(ctx) {
    const row = readData(await ctx.db.from("staff").select("id, role").eq("school_id", ctx.schoolId).eq("user_id", ctx.userId).maybeSingle());
    return row ? { id: row.id, principal: row.role === "principal" } : null;
  },
  async away(ctx, staffId, from, to) {
    const rows =
      readData(
        await ctx.db
          .from("staff_absences")
          .select("id")
          .eq("school_id", ctx.schoolId)
          .eq("staff_id", staffId)
          .is("withdrawn_at", null)
          .lte("starts_on", to)
          .gte("ends_on", from)
          .limit(1),
      ) ?? [];
    return rows.length > 0;
  },
  mine: (ctx, staffId) => readMyLeaveNow({ supabase: ctx.db, schoolId: ctx.schoolId, staffId }, ctx.today),
  kinds: (ctx) => readLeaveKinds(ctx.db, ctx.schoolId),
  async days(ctx, counts, from, to, half) {
    return Number(readData(await ctx.db.rpc("leave_days", { p_school: ctx.schoolId, p_counts: counts, p_from: from, p_to: to, p_half: half })) ?? 0);
  },
  async balance(ctx, staffId, typeId, day) {
    const rows = readData(await ctx.db.rpc("leave_balances", { p_school: ctx.schoolId, p_staff: staffId, p_day: day })) ?? [];
    const row = rows.find((r) => r.leave_type_id === typeId);
    const balance = row ? balanceFrom(row) : null;
    return row && balance ? { balance, paid: row.paid } : null;
  },
  async onLeave(ctx, from, to) {
    const rows = readData(await ctx.db.rpc("staff_on_leave", { p_school: ctx.schoolId, p_from: from, p_to: to })) ?? [];
    return rows.map((r) => ({ staffId: r.staff_id, name: r.full_name, startsOn: r.starts_on, endsOn: r.ends_on, half: r.half }));
  },
};

/** A kind's name without spacing, punctuation or case: "Casual Leave" and "casual-leave" are one. */
const squash = (s: string) => s.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
/** The name without a last "leave": "casual" for "Casual leave". */
const bare = (s: string) => s.replace(/leaves?$/, "");

/** A name's first letters: "cl" for "Casual leave", "lwp" for "Leave without pay". */
const initials = (s: string) =>
  s
    .normalize("NFC")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map((w) => w[0])
    .join("");

/**
 * The kind a name fits: the same name whatever its spacing or case; else
 * the only kind whose first letters it is, as staff say "CL" for Casual
 * leave; else the only kind whose name holds it ("casual" for "Casual
 * leave"); else the only kind whose name it holds ("casual leave for
 * Friday").
 */
export function kindNamed<K extends { name: string }>(kinds: readonly K[], asked: string): K | null {
  const key = squash(asked);
  if (key.length === 0) return null;
  const one = (found: K[]) => (found.length === 1 ? found[0] : null);
  const same = kinds.filter((k) => squash(k.name) === key);
  if (same.length > 0) return one(same);
  const short = kinds.filter((k) => initials(k.name).length >= 2 && initials(k.name) === key);
  if (short.length > 0) return one(short);
  const word = bare(key);
  if (word.length < 3) return null;
  const holding = kinds.filter((k) => squash(k.name).includes(word));
  if (holding.length > 0) return one(holding);
  return one(kinds.filter((k) => bare(squash(k.name)).length >= 3 && word.includes(bare(squash(k.name)))));
}

/** What a leave counts, in words: "2 school days", "half a school day", "84 days". */
export function countsInWords(days: number, counts: LeaveKind["counts"]): string {
  if (counts === "all_days") return daysInWords(days);
  if (days === 0.5) return "half a school day";
  return days === 1 ? "1 school day" : `${days} school days`;
}

/**
 * What the person has of the kind, and what this leave would leave, for the
 * card: "You have 5 of 12 days of Casual leave left this leave year. If
 * this is approved, 3 will be left." Days beyond what they have are without
 * pay (the owner's decision 3), so a leave that goes beyond says so.
 */
export function balanceLine(name: string, k: KindBalance, days: number): string | null {
  const b = k.balance;
  const unpaid = k.paid ? "" : " This kind of leave is without pay.";
  if (b.allowance === "year" && b.allowed !== null && b.left !== null) {
    const waiting = waitingInWords(b);
    const have =
      b.left < 0
        ? `You are ${daysInWords(-b.left)} beyond your ${b.allowed} ${b.allowed === 1 ? "day" : "days"} of ${name} this leave year.`
        : `You have ${b.left} of ${b.allowed} ${b.allowed === 1 ? "day" : "days"} of ${name} left this leave year.`;
    const after = b.left - b.waiting - days;
    const all = b.waiting > 0 ? "this and what is waiting are all" : "this is";
    const then =
      after >= 0
        ? ` If ${all} approved, ${after} will be left.`
        : ` If ${all} approved, you will be ${daysInWords(-after)} beyond what you have, and days beyond it are without pay.`;
    return `${have}${waiting ? ` ${waiting[0].toUpperCase()}${waiting.slice(1)}.` : ""}${then}${unpaid}`;
  }
  const words = balanceInWords(b);
  return `${name}: ${words[0].toLowerCase()}${words.slice(1)}.${unpaid}`;
}

/** Whether a leave of theirs not yet over covers any of these days, as apply_leave() asks it (a leave they came back from early ends the day before). */
function overlaps(l: { startsOn: string; endsOn: string; backOn: string | null }, from: string, to: string): boolean {
  const last = l.backOn !== null && addDays(l.backOn, -1) < l.endsOn ? addDays(l.backOn, -1) : l.endsOn;
  return l.startsOn <= to && last >= from;
}

const no = (notProposed: string, line: string, more: Record<string, unknown> = {}) => ({ output: { notProposed, ...more }, line });

const NO_LEAVE_ADMIN = "The admin's account takes no leave of its own.";

type ApplyInput = { kind: string | null; from: string; to: string | null; half: "first" | "second" | null; note: string | null; training?: boolean | null };

export function leaveTools(ctx: StaffToolContext, reads: LeaveToolReads = REAL_LEAVE_TOOL_READS): AnyRahatTool[] {
  const leaveLink: PageLink = { href: `/${ctx.slug}/leave`, title: `Open ${LEAVE_COPY.title}` };

  const myLeave: RahatTool<Record<string, never>> = {
    name: "my_leave",
    does: "read",
    description:
      "This person's OWN leave, as their Leave page shows it: for each kind of leave the school offers (Casual leave, Medical leave, Earned leave and the school's own), the days they have this leave year, taken and left, and days waiting for a decision; and their leave still to come or running now, waiting for a decision or approved, with where each stands. Days below nothing are leave without pay. Use it for \"How many casual leaves do I have left?\" or \"Is my leave approved?\". Only ever the person asking, never a colleague's, also for the principal and whoever approves leave, who decide on the Leave page.",
    input: z.object({}),
    async run() {
      if (ctx.who.admin) return { output: { notRead: NO_LEAVE_ADMIN }, line: "The admin takes no leave" };
      const me = await reads.me(ctx);
      if (!me) return { output: { notRead: "This person has no staff record at this school, so no leave of theirs is recorded here." }, line: "No staff record" };
      const mine = await reads.mine(ctx, me.id);
      if (mine.balances.length === 0 && mine.soon.length === 0) {
        return { output: { none: "The school offers no kind of leave on Rahat yet, and this person has no leave recorded." }, line: "No kinds of leave", links: [leaveLink] };
      }
      return {
        output: {
          ...(mine.year ? { leaveYear: datesInWords(mine.year.startsOn, mine.year.endsOn) } : {}),
          days: mine.balances.map((b) => {
            const waiting = waitingInWords(b);
            return { kind: b.name, ...(b.allowance === "year" && b.allowed !== null ? { allowed: b.allowed, taken: b.taken } : {}), days: balanceInWords(b), ...(waiting ? { waiting } : {}) };
          }),
          ...(mine.soon.length > 0
            ? { stillToCome: mine.soon.map((l) => ({ kind: l.typeName, when: datesInWords(l.startsOn, l.endsOn, l.half), standing: leaveStatus(l, ctx.today) })) }
            : { stillToCome: "None: no leave waiting for a decision or approved from today on." }),
          note: "Days beyond what they have of a kind are leave without pay. Colleagues see only that they're away and when, never the kind or the note.",
        },
        line: `${mine.balances.length} ${mine.balances.length === 1 ? "kind" : "kinds"} of leave, ${mine.soon.length} still to come`,
        links: [leaveLink],
      };
    },
  };

  const whoIsOnLeave: RahatTool<{ from: string | null; to: string | null }> = {
    name: "who_is_on_leave",
    does: "read",
    description: `Who of the school's staff is on approved leave between two days, at most ${ON_LEAVE_SPAN + 1} days, with their names and dates only, as "What's happening in school" on the home page says it: never the kind of leave or the note, which only they and whoever approves their leave see. Applications not yet approved are not listed. Use it for "Who is on leave this week?" or "Is Ritu on leave tomorrow?". Every member of staff may ask.`,
    input: z.object({
      from: z.iso.date().nullable().describe("The first day, YYYY-MM-DD; null for today"),
      to: z.iso.date().nullable().describe(`The last day, YYYY-MM-DD; null for a week from the first day (the first and the next ${WEEK})`),
    }),
    async run(input) {
      const from = input.from ?? ctx.today;
      const to = input.to ?? addDays(from, WEEK);
      if (to < from) return { output: { notRead: "The last day comes before the first." }, line: "Days the wrong way round" };
      if (daysBetween(from, to) > ON_LEAVE_SPAN) return { output: { notRead: `Ask about at most ${ON_LEAVE_SPAN + 1} days at a time.` }, line: "Too many days" };
      const [rows, me] = await Promise.all([reads.onLeave(ctx, from, to), ctx.who.admin ? Promise.resolve(null) : reads.me(ctx)]);
      const people = joinHalves(rows).map((r) => ({
        name: r.staffId === me?.id ? "You" : r.name,
        when: datesInWords(r.startsOn, r.endsOn),
        ...(r.half ? { half: "half a day" } : {}),
      }));
      return {
        output: {
          from: dayInWords(from),
          to: dayInWords(to),
          ...(people.length > 0 ? { onLeave: people } : { nobody: "Nobody of the school's staff is on approved leave on these days." }),
          note: "Names and dates only: the kind of leave and the note are not for colleagues.",
        },
        line: `${new Set(rows.map((r) => r.staffId)).size} on leave`,
      };
    },
  };

  const applyForLeave: RahatTool<ApplyInput> = {
    name: APPLY_LEAVE_TOOL,
    does: "draft",
    description: `Applies for leave for THIS PERSON, as Apply on their Leave page does: a kind of leave the school offers, from tomorrow up to a year ahead, whole days or the first or second half of one day, with a note for whoever approves it only if they gave one. Use it when they ask for leave, and for a later day they can't come ("I can't come tomorrow", "I'll be away from Monday to Wednesday"): a later day away is leave, while today is an emergency, told with its reason through "I can't come" (report_absence). Training the school sends them to is Duty leave when the school offers it; a training or workshop they chose themselves is their own paid leave, so pass training true with a kind that uses their paid days, and whoever approves their leave then decides whether it is paid or unpaid. It proposes a card naming the kind, the days, how many days it counts and what they would have left; nothing is sent until they press Approve, and then it goes to whoever approves their leave (the principal's own, when nobody approves it, is approved at once). Never for a colleague: whoever approves a colleague's leave records it on the Leave page.`,
    input: z.object({
      kind: z.string().trim().min(1).max(80).nullable().describe('The kind of leave as they named it ("casual", "Medical leave"); null when they named none'),
      from: z.iso.date().describe("The first day of leave, YYYY-MM-DD"),
      to: z.iso.date().nullable().describe("The last day of leave, YYYY-MM-DD; null when it is one day"),
      half: z.enum(["first", "second"]).nullable().describe("Only for half of one day: the first or the second half; null for whole days"),
      note: z.string().trim().min(1).max(FIELD_LIMITS.leaveNote).nullable().describe("A note for whoever approves it, in their words, only if they gave a reason or a note; null otherwise"),
      training: z.boolean().nullable().optional().describe("True only for a training or workshop they chose themselves (not one the school sends them to); null or false otherwise"),
    }),
    async run(input) {
      if (ctx.who.admin) return no(NO_LEAVE_ADMIN, "The admin takes no leave");
      const from = input.from;
      const to = input.to ?? from;
      const window = applyWindow(ctx.today, false);
      if (to < from) return no("The last day comes before the first.", "Days the wrong way round");
      if (from < window.from) return no(`${dayInWords(from)} has passed. Leave is applied for from today on; whoever approves their leave records leave already taken, on the Leave page.`, "A day that has passed");
      if (from > window.to || daysBetween(from, to) > LONGEST) return no(LEAVE_COPY.errors.whenApply, "Too far ahead or too long");
      if (input.half !== null && from !== to) return no(LEAVE_COPY.apply.halfOneDay, "Half of several days");
      // Leave is applied for beforehand: today is an emergency, sent with its reason as an absence (docs/leave.md).
      if (from === ctx.today) {
        return no(
          `Today is an emergency, never an application: propose it with ${REPORT_ABSENCE_TOOL}, with its reason (unwell or medical, a family emergency, or another emergency) and a line in their own words, asking them for whichever they have not said. Leave from tomorrow is applied for here.`,
          "Today is an emergency",
          { useInstead: REPORT_ABSENCE_TOOL },
        );
      }

      const [me, kinds] = await Promise.all([reads.me(ctx), reads.kinds(ctx)]);
      if (!me) return no("This person has no staff record at this school.", "No staff record");
      const staffId = me.id;
      if (kinds.length === 0) {
        return no('The school offers no kind of leave on Rahat yet, so there is no leave to apply for. A teacher who can\'t come tells the school with "I can\'t come" (report_absence), up to 14 days ahead.', "No kinds of leave");
      }
      const training = input.training === true;
      if (training && me.principal) {
        // The principal's own leave is approved as she applies when nobody approves it, and a training needs an approver to decide paid or unpaid.
        return no("A training they chose themselves needs someone to approve their leave and decide whether it is paid, which may not be so for the principal. Tell them to apply on their Leave page, with Training ticked.", "Use the Leave page");
      }
      const offered = training ? kinds.filter((k) => k.paidDays) : kinds;
      if (training && offered.length === 0) {
        return no("No kind of leave here uses paid days, which a training they chose themselves needs. Tell them to apply on their Leave page or ask whoever runs the school's leave.", "No kind fits");
      }
      const kind = input.kind === null ? (offered.length === 1 ? offered[0] : null) : kindNamed(kinds, input.kind);
      if (!kind) {
        return no(input.kind === null ? "Which kind of leave? Ask them which of these they mean." : `No kind of leave called "${input.kind}" here. Ask them which of these they mean.`, "Which kind?", {
          kinds: offered.map((k) => k.name),
        });
      }

      if (training && !kind.paidDays) {
        return no("A training they chose themselves is applied for with a kind of leave that uses their paid days. Ask them which of these they mean.", "Which kind?", {
          kinds: offered.map((k) => k.name),
        });
      }

      const mine = await reads.mine(ctx, staffId);
      const standing = mine.soon.find((l) => overlaps(l, from, to));
      if (standing) {
        const state = standing.state === "applied" ? "already waiting for a decision" : "already approved";
        return no(
          `This person has ${standing.typeName} ${state} on ${datesInWords(standing.startsOn, standing.endsOn, standing.half)}, which takes in some of those days. To change it, they take it back or cancel it on their Leave page, then ask again.`,
          "Already on leave then",
        );
      }

      const [days, balance, away] = await Promise.all([
        reads.days(ctx, kind.counts, from, to, input.half),
        reads.balance(ctx, staffId, kind.id, from),
        me.principal ? reads.away(ctx, staffId, from, to) : false,
      ]);
      if (days === 0) return no("The school is closed on every one of those days, so this leave would count no day. Nothing to apply for.", "Closed on those days");
      // The principal's own leave may be approved as they apply, and apply_leave() then refuses days they are already marked away.
      if (away) {
        return no(`This person already said they can't come on some of those days. To make them leave, they press "${coverCopy(DEFAULT_TERMS).cantCome.takeBack}" beside it on their home page, then ask again.`, "Already away then");
      }

      const checked = ApplyForLeave.safeParse({
        typeId: kind.id,
        typeName: kind.name,
        startsOn: from,
        endsOn: to,
        half: input.half,
        note: input.note,
        when: leaveWhen(from, to, input.half),
        counts: countsInWords(days, kind.counts),
        balance: balance ? balanceLine(kind.name, balance, days) : null,
        ...(me.principal ? { principal: true } : {}),
        ...(training ? { training: true } : {}),
      });
      if (!checked.success) return no("This could not be put on a card.", "Nothing to propose");
      return {
        output: { waiting: CARD_WAITING, kind: kind.name, counts: checked.data.counts, ...(checked.data.balance ? { days: checked.data.balance } : {}) },
        line: `Card waiting: ${kind.name}, ${checked.data.when}`,
        card: { tool: APPLY_LEAVE_TOOL, title: applyLeaveChange.title, proposal: checked.data, cannotUndo: false },
      };
    },
  };

  return [myLeave, whoIsOnLeave, applyForLeave];
}
