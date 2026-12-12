/**
 * The school's rulebook, from the Rahat bar (audit F-045, Harsh's answer a of
 * 8 December 2026; docs/adapting-plan.md, "The school's rulebook"): "What is
 * our rule on taking leave in exam week?" is answered from the rules the
 * school's heads agreed when the school started on Rahat, the ones for this
 * person, under the same headings School rules shows them
 * (app/[school]/rules/, lib/rulebook/view.ts), so the bar never says what the
 * page does not.
 *
 * Which lines a person reads is the database's answer, read through their own
 * session (school_rulebook_read, rulebook_line_is_mine(), migration
 * 20261209030000), exactly as School rules reads them. The admin's read
 * returns every line, the ones for other people and the ones taken out too:
 * the bar tells her who each line in use is for, as her page does, so a rule
 * for the transport in-charge is never quoted as hers, and leaves the lines
 * taken out to School rules.
 *
 * Read only: only the admin corrects a line, on School rules, and nobody adds
 * one there. The read is handed in, so the tests run without a database.
 */

import { z } from "zod";
import { readRulebookRows, readWhoFor } from "@/lib/rulebook/read";
import { rulebookView, type RulebookRow } from "@/lib/rulebook/view";
import type { WhoFor } from "@/lib/adapting/who-for";
import { RULEBOOK_WORDS } from "@/lib/rulebook/words";
import type { StaffToolContext } from "./context";
import type { AnyRahatTool, PageLink, RahatTool } from "./shape";

export const SCHOOL_RULES_TOOL = "school_rules";

export type SchoolRulesReads = {
  /** Every rulebook line the person reads, through their own session, as School rules reads them. */
  rows(ctx: StaffToolContext): Promise<RulebookRow[]>;
  /** For the admin only: who a line can be for, and every kind's name, as School rules reads them. */
  who(ctx: StaffToolContext): Promise<{ whoFor: WhoFor; kindNames: ReadonlyMap<string, string> }>;
};

export const REAL_SCHOOL_RULES_READS: SchoolRulesReads = {
  rows: (ctx) => readRulebookRows(ctx.db, ctx.schoolId),
  who: (ctx) => readWhoFor(ctx.db, ctx.schoolId),
};

export const SCHOOL_RULES_TOOL_WORDS = {
  /** Said with every answer that lists rules: what they are and what Rahat does with them. */
  note: "These are the rules the school's heads agreed when the school started on Rahat, as written. Rahat does not enforce them: quote them as they are.",
  /** Said when the rule asked about is not among them: each person reads only the rules for them. */
  notListed: "A rule that is not listed here is not written down for you in Rahat: it may be written for someone else, or not at all. The principal or the school's admin can say.",
  /** Said to the admin, who reads every rule in use. */
  forNote: "As the admin you read every rule in use. Each says who it is for: quote a rule for someone else as theirs, never as the admin's own.",
  /** Said to the admin, whose read also returns the lines taken out. */
  takenOut: "Rules the admin took out are not listed; School rules shows them to the admin, who can put one back.",
  /** Said to the admin when every rule is taken out. */
  allTakenOut: "Every rule of the school is taken out. School rules shows them to the admin, who can put one back.",
  link: RULEBOOK_WORDS.heading,
};
const W = SCHOOL_RULES_TOOL_WORDS;

export function schoolRulesTools(ctx: StaffToolContext, reads: SchoolRulesReads = REAL_SCHOOL_RULES_READS): AnyRahatTool[] {
  const page: PageLink = { href: `/${ctx.slug}/rules`, title: W.link };

  const tool: RahatTool<Record<string, never>> = {
    name: SCHOOL_RULES_TOOL,
    does: "read",
    description:
      "The rules this school's heads agreed when the school started on Rahat (the school's rulebook), the ones written for this person (for the admin, every rule in use, each with who it is for), as School rules shows them: under headings such as Staff leave or Attendance, and 'How this school does things' last. Use it for \"What is our rule on leave in exam week?\" or \"How does this school handle a late bus?\": find the rule among them and quote it as written. A rule not among them is not written down for this person in Rahat: it may be written for someone else, or not at all; say so, and that the principal or the admin can say. Rahat does not enforce these rules, and only the school's admin corrects one, on School rules.",
    input: z.object({}),
    async run() {
      const rows = await reads.rows(ctx);
      if (ctx.who.admin) {
        // Her read holds every line: the ones in use, each with who it is for, and never one taken out.
        const parts = rulebookView(rows, await reads.who(ctx))
          .map((p) => ({ heading: p.heading, lines: p.lines.filter((l) => l.takenOut === null) }))
          .filter((p) => p.lines.length > 0);
        const count = parts.reduce((n, p) => n + p.lines.length, 0);
        if (rows.length === 0) return { output: { none: RULEBOOK_WORDS.none }, line: "No rules written down", links: [page] };
        if (count === 0) return { output: { allTakenOut: W.allTakenOut }, line: "Every rule taken out", links: [page] };
        return {
          output: {
            rules: parts.map((p) => ({ heading: p.heading, lines: p.lines.map((l) => ({ rule: l.words, for: l.forName })) })),
            note: W.note,
            forNote: W.forNote,
            ...(rows.length > count ? { takenOut: W.takenOut } : {}),
          },
          line: `${count} ${count === 1 ? "rule" : "rules"} under ${parts.length} ${parts.length === 1 ? "heading" : "headings"}`,
          links: [page],
        };
      }
      const parts = rulebookView(rows, null);
      const count = parts.reduce((n, p) => n + p.lines.length, 0);
      if (count === 0) return { output: { none: RULEBOOK_WORDS.noneForYou }, line: "No rules written down for you", links: [page] };
      return {
        output: {
          rules: parts.map((p) => ({ heading: p.heading, lines: p.lines.map((l) => l.words) })),
          note: W.note,
          notListed: W.notListed,
        },
        line: `${count} ${count === 1 ? "rule" : "rules"} under ${parts.length} ${parts.length === 1 ? "heading" : "headings"}`,
        links: [page],
      };
    },
  };
  return [tool];
}
