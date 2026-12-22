/**
 * Notices, for every member of staff (the Rahat bar, pull request 11; the
 * notices pages, docs/build-plan.md, decision 6): the notices that reached
 * the person, the notices they sent with how each is going, and a notice
 * Rahat writes for them, proposed as a card.
 *
 * "Tell 3-A's parents the PTM is on Saturday at 10" proposes a card, "Send a
 * notice to Parents of 3-A", with the words Rahat wrote and how many families
 * it reaches today, which sends nothing until the person presses Approve
 * (lib/agent/changes/notices.ts and ./notices-run.ts in that folder). Rahat
 * drafts a notice's words and the sender sends it (the owner's decision 16,
 * 3 November 2026); a remark stays the teacher's own words, so no tool here
 * writes one.
 *
 * Who a notice may go to is the database's answer, never this file's, as on
 * "Write a notice": notice_audiences() names the groups the person may write
 * to, notice_children() the children whose parents they may write to, and
 * notice_reach() how many a notice reaches today (migration 20261029180000).
 * Every read runs under the person's own sign-in.
 *
 * The reads are handed in, so the tests run without a database.
 */

import { z } from "zod";
import { audienceKinds, audienceLabel, isNoticeAudience, NOTICE_AUDIENCES, NOTICE_LIMITS, noticesCopy, reachesParents, targetsFor, type AudienceKind, type AudienceRow, type NoticeAudience } from "@/lib/notices/compose";
import { readClearedKeys } from "@/lib/notices/cleared";
import { waitsForThem } from "@/lib/notices/staff-items";
import { readData } from "@/lib/supabase/read-guard";
import { DEFAULT_TERMS } from "@/lib/terms";
import { CARD_WAITING } from "../cards";
import { NOTICE_TOOL, NoticeDraft, noticeTitle } from "../changes/notices";
import type { StaffToolContext } from "./context";
import type { AnyRahatTool, RahatTool } from "./shape";

/** The newest notices one read lists. */
export const NOTICES_SHOWN = 20;

/** How much of a notice's words one read hands back. */
const BODY_SHOWN = 600;

export type NoticeChild = { id: string; name: string; admissionNo: string | null; place: string | null };

export type SentRow = {
  title: string;
  to: string;
  sentAt: string;
  dueOn: string | null;
  withdrawn: boolean;
  recipients: number;
  noSignIn: number;
  done: number;
  toParents: boolean;
  asksReply: boolean;
  replies: number;
};

export type ReceivedRow = {
  title: string;
  body: string | null;
  from: string;
  to: string;
  sentAt: string;
  dueOn: string | null;
  doneAt: string | null;
  forMe: boolean;
  withdrawn: boolean;
  /** Whether it is in their "Waiting for you" now: until Done or, with no deadline, until they clear it. */
  waiting: boolean;
};

export type NoticeReads = {
  /** The groups the person may write to (notice_audiences). */
  audiences(ctx: StaffToolContext): Promise<AudienceRow[]>;
  /** The children whose parents the person may write to, matching a name or admission number (notice_children). */
  children(ctx: StaffToolContext, search: string): Promise<NoticeChild[]>;
  /** How many a notice to this audience reaches today, or null when it is out of the person's reach (notice_reach). */
  reach(ctx: StaffToolContext, audience: NoticeAudience, targets: readonly string[]): Promise<{ count: number; noSignIn: number } | null>;
  /** The notices the person sent in the last year, the newest first (sent_notices). */
  sent(ctx: StaffToolContext): Promise<SentRow[]>;
  /** The notices that reached the person, and the school's notices to families they see (staff_notices). */
  received(ctx: StaffToolContext): Promise<ReceivedRow[]>;
};

export const REAL_NOTICE_READS: NoticeReads = {
  async audiences(ctx) {
    return readData(await ctx.db.rpc("notice_audiences", { s: ctx.schoolId })) ?? [];
  },
  async children(ctx, search) {
    const rows = readData(await ctx.db.rpc("notice_children", { p_school_id: ctx.schoolId, p_search: search })) ?? [];
    return rows.map((c) => ({ id: c.student_id, name: c.full_name, admissionNo: c.admission_no, place: c.place }));
  },
  async reach(ctx, audience, targets) {
    const { data, error } = await ctx.db.rpc("notice_reach", { p_school_id: ctx.schoolId, p_audience: audience, p_targets: [...targets] });
    if (error && (error.hint === "notice_out_of_reach" || error.hint === "notice_audience_unknown" || error.hint === "notice_not_staff" || error.code === "42501")) return null;
    const row = readData({ data, error })?.[0];
    return { count: row?.recipient_count ?? 0, noSignIn: row?.no_sign_in_count ?? 0 };
  },
  async sent(ctx) {
    const rows = readData(await ctx.db.rpc("sent_notices", { s: ctx.schoolId })) ?? [];
    return rows.map((r) => ({
      title: r.title,
      to: r.audience_label,
      sentAt: r.sent_at,
      dueOn: r.due_on,
      withdrawn: r.withdrawn_at !== null,
      recipients: r.recipient_count,
      noSignIn: r.no_sign_in_count,
      done: r.done_count,
      toParents: isNoticeAudience(r.audience) && reachesParents(r.audience),
      asksReply: r.asks_reply,
      replies: r.reply_count,
    }));
  },
  async received(ctx) {
    const rows = readData(await ctx.db.rpc("staff_notices", { s: ctx.schoolId })) ?? [];
    // The same rule as their "Waiting for you" (lib/notices/staff-items.ts, app/[school]/notices/waiting-reads.ts).
    const waits = rows.filter(waitsForThem);
    const cleared = await readClearedKeys(ctx.db, waits.filter((r) => r.due_on === null).map((r) => `notice:${r.notice_id}`));
    const waiting = new Set(waits.map((r) => r.notice_id).filter((id) => !cleared.has(`notice:${id}`)));
    return rows.map((r) => ({
      title: r.title,
      body: r.body,
      from: r.sender_name,
      to: r.audience_label,
      sentAt: r.sent_at,
      dueOn: r.due_on,
      doneAt: r.done_at,
      forMe: r.for_me,
      withdrawn: r.withdrawn_at !== null,
      waiting: waiting.has(r.notice_id),
    }));
  },
};

const copy = noticesCopy(DEFAULT_TERMS);

const squash = (s: string) => s.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, "");

/** The option the person named: by its label whatever its spacing, dash or case, or the one label that holds what they wrote. */
function pickOption(options: AudienceKind["options"], asked: string): AudienceKind["options"][number] | null {
  const key = squash(asked);
  if (key.length === 0) return null;
  const same = options.filter((o) => squash(o.label) === key);
  if (same.length === 1) return same[0]!;
  const holds = options.filter((o) => squash(o.label).includes(key));
  return holds.length === 1 ? holds[0]! : null;
}

/** "Parents of a Section: 3-A, 3-B", for the model, so it can ask the person. */
const kindWords = (k: AudienceKind) => ({ audience: k.audience, means: copy.kinds[k.audience], ...(k.options.length > 0 ? { choices: k.options.map((o) => o.label) } : {}) });

const childWords = (c: NoticeChild) => [c.name, c.place, c.admissionNo ? `admission no. ${c.admissionNo}` : null].filter(Boolean).join(", ");

const cut = (s: string | null) => (s === null ? null : s.length <= BODY_SHOWN ? s : `${s.slice(0, BODY_SHOWN - 1)}…`);

export function noticeTools(ctx: StaffToolContext, reads: NoticeReads = REAL_NOTICE_READS): AnyRahatTool[] {
  const noticesForMe: RahatTool<Record<string, never>> = {
    name: "notices_for_me",
    does: "read",
    description:
      "The notices that reached this person at the school, the newest first: each one's title, its words, who sent it, who it was to, when, its deadline, whether it is still in the person's \"Waiting for you\", and, on one with a deadline, whether they have marked it done (one with no deadline has nothing to mark: it waits until they clear it from their own list); with the school's notices to families the person sees, marked as not for them.",
    input: z.object({}),
    async run() {
      const rows = (await reads.received(ctx)).filter((r) => !r.withdrawn);
      return {
        output: {
          notices: rows.slice(0, NOTICES_SHOWN).map((r) => ({
            title: r.title,
            words: cut(r.body),
            from: r.from,
            to: r.to,
            sentAt: r.sentAt,
            deadline: r.dueOn,
            forThisPerson: r.forMe,
            ...(r.forMe ? { waitingForThem: r.waiting } : {}),
            ...(r.forMe && r.dueOn !== null ? { done: r.doneAt !== null } : {}),
          })),
          ...(rows.length > NOTICES_SHOWN ? { olderNotListed: rows.length - NOTICES_SHOWN } : {}),
        },
        line: `${rows.length} ${rows.length === 1 ? "notice" : "notices"}`,
      };
    },
  };

  const sentNotices: RahatTool<Record<string, never>> = {
    name: "sent_notices",
    does: "read",
    description:
      "The notices this person sent in the last year, the newest first: each one's title, who it was to, when it was sent, its deadline, how many it reached, how many of those children have no parent on Rahat yet, how many marked it done when it has a deadline, replies when it asked for one, and whether it was withdrawn.",
    input: z.object({}),
    async run() {
      const rows = await reads.sent(ctx);
      if (rows.length === 0) return { output: { none: copy.sent.none }, line: "No notices sent" };
      return {
        output: {
          notices: rows.slice(0, NOTICES_SHOWN).map((r) => ({
            title: r.title,
            to: r.to,
            sentAt: r.sentAt,
            deadline: r.dueOn,
            reached: r.recipients,
            ...(r.toParents && r.noSignIn > 0 ? { childrenWithNoParentOnRahat: r.noSignIn } : {}),
            // Only a notice with a deadline has a Done to press.
            ...(r.dueOn !== null ? { markedDone: r.done } : {}),
            ...(r.asksReply ? { replied: r.replies > 0 } : {}),
            withdrawn: r.withdrawn,
          })),
          ...(rows.length > NOTICES_SHOWN ? { olderNotListed: rows.length - NOTICES_SHOWN } : {}),
        },
        line: `${rows.length} ${rows.length === 1 ? "notice" : "notices"} sent`,
      };
    },
  };

  type DraftAsk = { audience: NoticeAudience; to: string[]; title: string; body: string; deadline: string | null; urgent: boolean };

  const draftNotice: RahatTool<DraftAsk> = {
    name: NOTICE_TOOL,
    does: "draft",
    description: [
      "Proposes a notice as a card, with the words written for the person: write a short, plain notice in a school's voice from what they said, a one-line title and the text: a whole notice parents can act on, saying what it is about, when it is, and what they must do and by when, as far as the person said, with a day they named written as its date (\"Friday, 13 November 2026\"). Add no fact they did not give (no time, place or date of your own). It sends nothing: the person reads it on the card, edits it if they like, and presses Approve, Edit or Decline, and Approve sends it.",
      "audience is who it goes to: school (parents of the whole school), classes (parents of one or more Classes), section (parents of one Section), group (parents of one teaching group), student_group (parents of the children in one house, club or team), child (one child's parents), staff (all staff), staff_classes (teachers of one or more Classes), staff_subject (teachers of one subject), staff_department (everyone in one of the school's departments, such as Finance).",
      "to names them as the school does: the Classes, the Section (\"3-A\"), the teaching group, the house, club or team, the child (name or admission number), the subject, or the department; empty for school and staff.",
      "deadline is a day they must act by, only when the person gave one. urgent only when they must know or act today or tomorrow.",
      "A notice is one-way: nobody can answer it. When the person wants one child's parents to answer or write back, use draft_message to them instead, which starts a conversation the family can answer.",
      "A word to one child's parents about that child (\"write to Aarav's parents that he left his water bottle in class\", how he did today, a worry) is a message, not a notice: use draft_message to them. A notice to one child's parents is only for a formal notice that family alone must act on, such as a form to sign.",
      "A circular, a letter or any document the person asks you to write or make goes in their own My documents with create_file, not in a notice.",
      "When it answers with the groups the person may write to, or the children a name fits, ask the person which they mean. A remark about a child is the teacher's own words: never write one as a notice.",
    ].join(" "),
    input: z.object({
      audience: z.enum(NOTICE_AUDIENCES),
      to: z.array(z.string().trim().min(1).max(120)).max(30).describe('The Classes, Section, teaching group, house, club or team, child, subject or department, as the school names them; [] for school and staff'),
      title: z.string().trim().min(1).max(NOTICE_LIMITS.title).describe("A one-line title, the short line everyone sees first"),
      body: z.string().trim().max(NOTICE_LIMITS.body).describe("The notice's words"),
      deadline: z.iso.date().nullable().describe("YYYY-MM-DD, or null"),
      urgent: z.boolean(),
    }),
    async run({ audience, to, title, body, deadline, urgent }) {
      if (deadline !== null && deadline < ctx.today) return { output: { notProposed: `The deadline ${deadline} has passed (today is ${ctx.today}).` }, line: "A deadline that has passed" };
      const oneLine = title.replace(/\s+/g, " ").trim();

      const rows = await reads.audiences(ctx);
      const writesToParents = rows.some((r) => r.audience === "school" || r.audience === "classes" || r.audience === "section" || r.audience === "group");
      const kinds = audienceKinds(rows, writesToParents);
      if (kinds.length === 0) return { output: { notProposed: "This person may not send notices at this school." }, line: "May not send notices" };
      const kind = kinds.find((k) => k.audience === audience);
      if (!kind) {
        return { output: { notProposed: `This person can't send a notice to ${copy.kinds[audience].toLowerCase()}.`, mayWriteTo: kinds.map(kindWords) }, line: "Not an audience of theirs" };
      }

      let targets: string[] = [];
      let labels: string[] = [];
      const shape = targetsFor(audience);
      if (audience === "child") {
        if (to.length !== 1) return { output: { notProposed: "Name the one child whose parents it is for." }, line: "Which child?" };
        const found = await reads.children(ctx, to[0]!);
        const exact = found.filter((c) => squash(c.name) === squash(to[0]!) || (c.admissionNo !== null && squash(c.admissionNo) === squash(to[0]!)));
        const pick = found.length === 1 ? found : exact.length === 1 ? exact : [];
        if (pick.length !== 1) {
          return {
            output:
              found.length === 0
                ? { notProposed: `No child within this person's reach matches "${to[0]}".` }
                : { notProposed: `More than one child matches "${to[0]}". Ask the person which.`, children: found.map(childWords) },
            line: found.length === 0 ? "No such child" : "Several children match",
          };
        }
        targets = [pick[0]!.id];
        labels = [pick[0]!.name];
      } else if (shape !== "none") {
        if (to.length === 0 || (shape === "one" && to.length > 1)) {
          return { output: { notProposed: `Say which: ${copy.which[audience as keyof typeof copy.which] ?? ""}`, choices: kind.options.map((o) => o.label) }, line: "Which ones?" };
        }
        const picked = to.map((t) => ({ asked: t, option: pickOption(kind.options, t) }));
        const missing = picked.filter((p) => p.option === null).map((p) => p.asked);
        if (missing.length > 0) {
          return { output: { notProposed: `Not one this person may write to: ${missing.join(", ")}.`, choices: kind.options.map((o) => o.label) }, line: "Not one of theirs" };
        }
        const chosen = [...new Map(picked.map((p) => [p.option!.id, p.option!] as const)).values()];
        // In the school's order, as the form and send_notice() name them.
        const order = new Map(kind.options.map((o, i) => [o.id, i] as const));
        chosen.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
        targets = chosen.map((o) => o.id);
        labels = chosen.map((o) => o.label);
      } else if (to.length > 0) {
        // A name dropped here would send the notice to everyone, and a notice can't be taken back (#1557).
        return {
          output: { notProposed: `${copy.kinds[audience]} takes no names, and "${to.join(", ")}" was named. If it is for those only, use the audience that names them; if for everyone, send to as [].`, mayWriteTo: kinds.map(kindWords) },
          line: "Which ones?",
        };
      }

      const reach = await reads.reach(ctx, audience, targets);
      if (reach === null) return { output: { notProposed: copy.errors.gone, mayWriteTo: kinds.map(kindWords) }, line: "Out of reach" };
      if (reach.count === 0) return { output: { notProposed: copy.reach.nobody }, line: "Nobody to reach" };

      const proposal = {
        audience,
        targets,
        to: audienceLabel(audience, labels),
        reaches: reach.count,
        noSignIn: reach.noSignIn,
        title: oneLine,
        body,
        dueOn: deadline,
        urgent,
      };
      const checked = NoticeDraft.safeParse(proposal);
      if (!checked.success) return { output: { notProposed: "This notice could not be put on a card." }, line: "Nothing to propose" };
      return {
        output: { waiting: CARD_WAITING, to: proposal.to, reaches: copy.reach.reaches(reach.count, reachesParents(audience)) },
        line: `Card waiting: a notice to ${proposal.to}, ${reach.count} reached`,
        card: { tool: NOTICE_TOOL, title: noticeTitle(proposal.to), proposal: checked.data, cannotUndo: true },
      };
    },
  };

  return [draftNotice, noticesForMe, sentNotices];
}
