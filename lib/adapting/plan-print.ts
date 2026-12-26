/**
 * The week-two plan as a PDF the school keeps (docs/adapting-plan.md,
 * section 5.5): the owner reads a version on the plan's page, checks it, and
 * downloads this to send to the principal and the school's other decision
 * makers, who give their go-ahead on it (the owner, 28 November 2026). The
 * same parts, in the same order and words, as planText() in ./plan.ts and the
 * page's PlanDocument, laid out on A4 in the documents' own print type, so a
 * principal needs no sign-in to read it. Each procedure is drawn as a flow
 * diagram with its steps in words beside it (the owner, 28 November 2026).
 *
 * It carries no name of who said what: the plan holds none (section 5.5).
 * Printed by lib/documents/print/pdf.ts, with scripts off and no request
 * leaving the page.
 */

import { pageCss } from "@/lib/documents/print/page";
import { printFontFaces } from "@/lib/documents/print/print-fonts";
import { DEFAULT_DOCUMENT_FONT } from "@/lib/documents/fonts";
import { ANSWER_WORDS, dateWords, sentence, splitProcedures, withSource, type Procedure, type WeekTwoPlan } from "./plan";
import { FLOW_COPY, flowOf } from "./procedure-flow";

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
const list = (items: readonly string[]) => `<ul>${items.map((i) => `<li>${escape(i)}</li>`).join("")}</ul>`;

/** The file's title, and the name it is saved under: the version first, so a long school name cut short never hides it. */
export function planTitle(plan: WeekTwoPlan, version: number): string {
  return `Version ${version} of the plan for ${plan.schoolName}`;
}

/**
 * A procedure's steps drawn as a flow diagram, as the page draws it
 * (app/team/[school]/plan/ProcedureFlow.tsx): boxes joined by arrows, and a
 * question with Yes going down to what to do and No going round it. Boxes
 * made of the page's own text, so a long word wraps and never leaves its box.
 */
function flowHtml(procedure: Procedure): string {
  const down = (kind = "", word = "") => `<div class="down ${kind}">${word}</div>`;
  const box = (words: string, n?: number) => `<div class="box">${n === undefined ? "" : `<b>${n}</b> `}${escape(words)}</div>`;
  const parts = flowOf(procedure.steps).map((s) =>
    s.asks === null
      ? `${box(s.does, s.n)}${down()}`
      : `<div class="asks"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polygon points="8,1 92,1 99.5,50 92,99 8,99 0.5,50" vector-effect="non-scaling-stroke"/></svg><span><b>${s.n}</b> ${escape(s.asks)}</span><i class="round">${FLOW_COPY.no}</i></div>` +
        `<div class="on-yes">${down("yes", FLOW_COPY.yes)}${box(s.does)}${down("joins")}<i class="round"></i></div>`,
  );
  return `<figure class="flow" role="img" aria-label="${escape(FLOW_COPY.drawn(procedure.name))}">${parts.join("")}<div class="end">${FLOW_COPY.end}</div></figure>`;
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
  if (plan.procedures.length > 0) {
    const { rules, drawn } = splitProcedures(plan.procedures);
    out.push("<h2>How this school does things</h2>");
    if (rules.length > 0) out.push(list(rules.map(withSource)));
    for (const l of drawn) {
      const steps = l.procedure.steps.map((s, i) => `<li><b>${i + 1}.</b> <span>${escape(s)}</span></li>`).join("");
      out.push(`<section class="whole"><h3>${escape(l.procedure.name)}</h3>`, `<p>${escape(withSource(l))}</p>`, `<div class="procedure">${flowHtml(l.procedure)}<ol>${steps}</ol></div></section>`);
    }
  }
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

/** The flow diagram on the left, its steps on the right; a procedure stays on one page with its name, and one longer than a page never splits a box. */
const PROCEDURE_CSS = `
.procedure { display: grid; grid-template-columns: 74mm minmax(0, 1fr); column-gap: 12mm; align-items: start; margin: 0 0 1.2em; }
.whole { break-inside: avoid; }
.whole > p { break-after: avoid; }
.procedure ol { list-style: none; margin: 0; padding: 0; }
.procedure li { display: grid; grid-template-columns: 1.8em minmax(0, 1fr); margin: 0 0 0.5em; overflow-wrap: anywhere; break-inside: avoid; }
.procedure b { font-weight: 700; }
.flow { box-sizing: border-box; width: 100%; margin: 0; padding-right: 9mm; font-size: 9.5pt; line-height: 1.3; text-align: center; }
.flow .box, .flow .asks, .flow .end { position: relative; box-sizing: border-box; overflow-wrap: anywhere; break-inside: avoid; }
.flow .box { border: 0.3mm solid #000; border-radius: 1mm; padding: 1.8mm 2.5mm; }
.flow .asks { padding: 2.6mm 8mm; }
.flow .asks svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; fill: #fff; stroke: #000; stroke-width: 0.3mm; }
.flow .asks span { position: relative; }
.flow .end { width: 22mm; margin: 0 auto; border: 0.3mm solid #000; border-radius: 5mm; padding: 1.2mm 2mm; }
.flow .down { position: relative; height: 6mm; width: 0; margin: 0 auto; border-left: 0.3mm solid #000; break-after: avoid; break-before: avoid; }
.flow .down::after { content: ""; position: absolute; left: -1.35mm; bottom: 0; border: 1.2mm solid transparent; border-top: 1.8mm solid #000; border-bottom: 0; }
.flow .down.yes { text-indent: 1.5mm; line-height: 5mm; white-space: nowrap; }
.flow .down.joins { height: 8mm; }
.flow .on-yes { position: relative; break-inside: avoid; }
.flow .round { position: absolute; font-style: normal; box-sizing: border-box; border-right: 0.3mm solid #000; }
.flow .asks .round { left: 99.5%; right: -7mm; top: 50%; bottom: 0; border-top: 0.3mm solid #000; }
.flow .on-yes .round { left: 50%; right: -7mm; top: 0; bottom: 4.5mm; border-bottom: 0.3mm solid #000; }
`;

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
${PROCEDURE_CSS}
</style>
</head>
<body>${planHtml(plan, version)}</body>
</html>`;
}
