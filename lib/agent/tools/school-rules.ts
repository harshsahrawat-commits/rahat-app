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
 * returns the lines taken out too; the bar, like everyone's page, lists only
 * the lines in use, and School rules shows the admin the rest.
 *
 * Read only: only the admin corrects a line, on School rules, and nobody adds
 * one there. The read is handed in, so the tests run without a database.
 */

import { z } from "zod";
import { readRulebookRows } from "@/lib/rulebook/read";
import { rulebookView, type RulebookRow } from "@/lib/rulebook/view";
import { RULEBOOK_WORDS } from "@/lib/rulebook/words";
import type { StaffToolContext } from "./context";
import type { AnyRahatTool, PageLink, RahatTool } from "./shape";

export const SCHOOL_RULES_TOOL = "school_rules";

export type SchoolRulesReads = {
  /** Every rulebook line the person reads, through their own session, as School rules reads them. */
  rows(ctx: StaffToolContext): Promise<RulebookRow[]>;
};

export const REAL_SCHOOL_RULES_READS: SchoolRulesReads = {
  rows: (ctx) => readRulebookRows(ctx.db, ctx.schoolId),
};

export const SCHOOL_RULES_TOOL_WORDS = {
  /** Said with every answer that lists rules: what they are and what Rahat does with them. */
  note: "These are the rules the school's heads agreed when the school started on Rahat, as written. Rahat does not enforce them: quote them as they are.",
  /** Said when the rule asked about is not among them. */
  notListed: "A rule that is not listed here is not written down in Rahat: the principal or the school's admin can say.",
  /** Said to the admin, whose read also returns the lines taken out. */
  takenOut: "Rules the admin took out are not listed; School rules shows them to the admin, who can put one back.",
  link: `Open ${RULEBOOK_WORDS.heading}`,
};
const W = SCHOOL_RULES_TOOL_WORDS;

export function schoolRulesTools(ctx: StaffToolContext, reads: SchoolRulesReads = REAL_SCHOOL_RULES_READS): AnyRahatTool[] {
  const page: PageLink = { href: `/${ctx.slug}/rules`, title: W.link };

  const tool: RahatTool<Record<string, never>> = {
    name: SCHOOL_RULES_TOOL,
    does: "read",
    description:
      "The rules this school's heads agreed when the school started on Rahat (the school's rulebook), the ones that apply to this person, as School rules shows them: under headings such as Staff leave or Attendance, and 'How this school does things' last. Use it for \"What is our rule on leave in exam week?\" or \"How does this school handle a late bus?\": find the rule among them and quote it as written. A rule not among them is not written down in Rahat: say so, and that the principal or the admin can say. Rahat does not enforce these rules, and only the school's admin corrects one, on School rules.",
    input: z.object({}),
    async run() {
      const parts = rulebookView(await reads.rows(ctx), null);
      const count = parts.reduce((n, p) => n + p.lines.length, 0);
      const admin = ctx.who.admin ? { takenOut: W.takenOut } : {};
      if (count === 0) return { output: { none: RULEBOOK_WORDS.none, ...admin }, line: "No rules written down", links: [page] };
      return {
        output: {
          rules: parts.map((p) => ({ heading: p.heading, lines: p.lines.map((l) => l.words) })),
          note: W.note,
          notListed: W.notListed,
          ...admin,
        },
        line: `${count} ${count === 1 ? "rule" : "rules"} under ${parts.length} ${parts.length === 1 ? "heading" : "headings"}`,
        links: [page],
      };
    },
  };
  return [tool];
}
