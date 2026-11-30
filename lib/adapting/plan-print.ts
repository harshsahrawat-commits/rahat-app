/**
 * The week-two plan as a PDF the school keeps (docs/adapting-plan.md,
 * section 5.5): the owner reads a version on the plan's page, checks it, and
 * downloads this to send to the principal and the school's other decision
 * makers, who give their go-ahead on it (the owner, 28 November 2026). The
 * same parts, in the same order and words, as planText() in ./plan.ts and the
 * page's PlanDocument, laid out on A4 in the documents' own print type, so a
 * principal needs no sign-in to read it.
 *
 * It carries no name of who said what: the plan holds none (section 5.5).
 * Printed by lib/documents/print/pdf.ts, with scripts off and no request
 * leaving the page.
 */

import { pageCss } from "@/lib/documents/print/page";
import { printFontFaces } from "@/lib/documents/print/print-fonts";
import { DEFAULT_DOCUMENT_FONT } from "@/lib/documents/fonts";
import { ANSWER_WORDS, dateWords, sentence, withSource, type WeekTwoPlan } from "./plan";

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
const list = (items: readonly string[]) => `<ul>${items.map((i) => `<li>${escape(i)}</li>`).join("")}</ul>`;

/** The file's title, and the name it is saved under: the version first, so a long school name cut short never hides it. */
export function planTitle(plan: WeekTwoPlan, version: number): string {
  return `Version ${version} of the plan for ${plan.schoolName}`;
}

/** The plan's parts as HTML, every word escaped. */
export function planHtml(plan: WeekTwoPlan, version: number): string {
  const out: string[] = [
    `<h1>The plan for ${escape(plan.schoolName)}</h1>`,
    `<p class="made">Version ${version}, made on ${escape(dateWords(plan.madeOn))}.</p>`,
    "<h2>What Rahat will set up</h2>",
  ];
  for (const part of plan.setUp) out.push(`<h3>${escape(part.heading)}</h3>`, list(part.lines.map(withSource)));
  out.push("<h3>Who handles finance</h3>", list(plan.finance.length > 0 ? plan.finance : ["Nobody yet."]));
  if (plan.access.length > 0) out.push("<h3>Who will be able to see what</h3>", list(plan.access.map(sentence)));
  if (plan.procedures.length > 0) out.push("<h2>How this school does things</h2>", list(plan.procedures.map(withSource)));
  if (plan.choices.length > 0) {
    out.push("<h2>Where the school said two things</h2>", "<p>For each, please choose the one Rahat should follow.</p>");
    for (const c of plan.choices) out.push(`<h3>${escape(c.what)}</h3>`, list(c.accounts.map(withSource)));
  }
  if (plan.notYet.length > 0) {
    out.push(
      "<h2>What Rahat does not do yet</h2>",
      list(plan.notYet.map((l) => [withSource(l), l.why === null ? null : `Rahat would need: ${sentence(l.why)}`, ANSWER_WORDS[l.answer]].filter((p) => p !== null).join(" "))),
    );
  }
  return out.join("\n");
}

/** The whole printable page, ready for printPdf(), with its fonts inside it. */
export async function printablePlan(plan: WeekTwoPlan, version: number): Promise<string> {
  const font = DEFAULT_DOCUMENT_FONT;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${escape(planTitle(plan, version))}</title>
<style>
${await printFontFaces(font)}
${pageCss(font)}
.made { color: #444; }
li { margin: 0 0 0.25em; }
</style>
</head>
<body>${planHtml(plan, version)}</body>
</html>`;
}
