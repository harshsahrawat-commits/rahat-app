/**
 * A teacher's kept answer, in a parent's own Rahat (capability 3, R13's
 * third part; docs/communication.md, "Standing answers"; the owner's
 * decision 8, 17 October 2026). Part of the parent's "look first": before
 * Rahat proposes a message to the school, it looks for an answer a teacher
 * already typed for the other parents of the child's Section or subject in
 * the last day and a half (lib/requests/standing-find.ts), and gives the
 * first that both checks pass (lib/requests/standing-checks.ts) in fixed
 * words: "Ritu Sharma answered this for the parents of 4-A today: chapters
 * 4 to 7".
 *
 * Under the answer, "Not what you asked? Ask Ritu Sharma" opens the
 * parent's own New message with the child, Ritu and their question already
 * filled in, and the kept answer named (&kept=), so sending it counts on
 * Ritu's page as one parent it wasn't right for (app/api/parent/requests).
 * A button, not a card: a card would wait in the parent's "Waiting for
 * you" for a week every time an answer was given.
 *
 * The reads are handed in, so the tests run without a database or a model.
 */

import { z } from "zod";
import { FAMILY_NEW_MESSAGE_PATH } from "@/lib/requests/family-messages";
import { STANDING_CHECKER } from "@/lib/requests/standing-checks";
import { findKeptAnswer, type KeptDeps } from "@/lib/requests/standing-find";
import type { ChildAudiences } from "@/lib/requests/standing-find";
import { findChild } from "./parent-child";
import type { ParentToolContext } from "./parents";
import { ownPath, type PageLink, type RahatTool } from "./shape";

export const KEPT_ANSWER_TOOL = "kept_answer";

export type KeptReads = {
  /** Whether a checker is switched on: while none is, the parent's Rahat is not offered the read at all. */
  on: boolean;
  /** The child's Section and teaching groups, from their address book under the parent's sign-in. */
  audiences(ctx: ParentToolContext, childId: string, section: string | null): Promise<ChildAudiences>;
  /** The kept answers, their count, and who checks them. */
  deps(): Promise<KeptDeps>;
};

export const REAL_KEPT_READS: KeptReads = {
  on: STANDING_CHECKER !== "off",
  async audiences(ctx, childId, section) {
    const { readChildAudiences } = await import("@/lib/requests/standing-reads");
    return readChildAudiences(ctx.db, ctx.schoolId, childId, section);
  },
  async deps() {
    const [{ createAdminClient }, reads, { liveStandingChecks }] = await Promise.all([
      import("@/lib/supabase/admin"),
      import("@/lib/requests/standing-reads"),
      import("@/lib/requests/standing-checks"),
    ]);
    const checks = await liveStandingChecks();
    // Off, or no key: nothing is read with the secret key at all.
    if (!checks) return { checks: null, kept: async () => [], countGiven: async () => {} };
    const admin = createAdminClient();
    return {
      checks,
      kept: (schoolId, sectionIds, groupIds, now) => reads.readKeptAnswers(admin, schoolId, sectionIds, groupIds, now),
      async countGiven(k) {
        try {
          if (!(await reads.addToKeptCount(admin, k.id, "reuse_count"))) console.error("[kept_answer] the count did not change:", k.id);
        } catch (err) {
          console.error("[kept_answer] couldn't count:", err);
        }
      },
    };
  },
};

/** The button under a kept answer: the parent's New message to its author, their question filled in when it fits. */
export function notWhatAskedLink(at: { childId: string; authorStaffId: string; authorName: string; keptId: string; question: string }): PageLink {
  const base = `${FAMILY_NEW_MESSAGE_PATH}?child=${encodeURIComponent(at.childId)}&to=staff:${encodeURIComponent(at.authorStaffId)}&kept=${encodeURIComponent(at.keptId)}`;
  const withWords = `${base}&words=${encodeURIComponent(at.question)}`;
  // First: the kept answer's words say "the button below", and its check makes it the slowest of the reads beside it.
  // button-words-allow: pressing it tells the teacher the kept answer missed what was asked (it counts on her answer), so "Not what you asked?" stays.
  return { href: ownPath(withWords) ? withWords : base, title: `Not what you asked? Ask ${at.authorName}`, first: true };
}

const CHILD = z.string().max(120).nullable().describe("The child's name as the parent said it; null when they have one child here");

export function parentKeptTools(ctx: ParentToolContext, reads: KeptReads = REAL_KEPT_READS, now: () => Date = () => new Date()): RahatTool<{ child: string | null; question: string }>[] {
  const kept: RahatTool<{ child: string | null; question: string }> = {
    name: KEPT_ANSWER_TOOL,
    does: "read",
    description: [
      "Looks for an answer a teacher already typed for the other parents of the child's Section or subject in the last day and a half, when the parent asks something about the class (a test's chapters, homework, what to bring or wear, a trip or an event).",
      "It gives one only when it answers the same question and holds for every parent, in fixed words with the teacher's name and day: give it in exactly those words, add nothing to it, and say that the button below asks that teacher if it isn't what they asked.",
      "When it finds none, look in the parent's other reads, then propose a message.",
    ].join(" "),
    input: z.object({
      child: CHILD,
      question: z.string().trim().min(1).max(500).describe("The parent's question, in their own words"),
    }),
    async run({ child: asked, question }) {
      const found = findChild(await ctx.children(), asked);
      if (!("child" in found)) return found;
      const child = found.child;
      const audiences = await reads.audiences(ctx, child.id, child.section);
      const result = await findKeptAnswer(await reads.deps(), { schoolId: ctx.schoolId, audiences, question, now: now() });
      if ("none" in result && result.none === "cannot_check") {
        // Switched on but its key is not set: say nothing about whether a teacher answered.
        return { output: { none: "Teachers' answers to other parents can't be looked at just now." }, line: "No kept answer" };
      }
      if ("none" in result) {
        return {
          output: { none: `No teacher has answered this for the other parents of ${child.name}'s Section or subjects in the last day and a half.` },
          line: "No kept answer",
        };
      }
      const k = result.found;
      const links = k.authorStaffId ? [notWhatAskedLink({ childId: child.id, authorStaffId: k.authorStaffId, authorName: k.authorName, keptId: k.id, question })] : [];
      return {
        output: {
          answer: result.says,
          sayIt: "Give this answer in exactly these words, and add nothing to it.",
          ...(links.length ? { notWhatTheyAsked: `The button below asks ${k.authorName} instead, if it isn't what they asked.` } : {}),
        },
        line: `${k.authorName}'s answer, given again`,
        links,
      };
    },
  };
  return reads.on ? [kept] : [];
}
