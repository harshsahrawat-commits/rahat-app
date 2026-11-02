/**
 * Paste from Word (the documents' core brief, pull request 3): Word puts its
 * lists on the clipboard as ordinary paragraphs, each with its bullet or
 * number typed in front ("·", "1.", "a)") and a level in its style
 * (mso-list: l0 level2 lfo1), plus comments and tags only Word reads. This
 * turns them into real bulleted and numbered lists, nested by level, and
 * drops the rest, before the editor reads the paste. Google Docs already
 * pastes real lists, and its bold wrapper is handled by the editor's own
 * rules.
 *
 * It works on the HTML text, so it runs the same in the browser and in the
 * tests.
 */

const WORD_MARKERS = /class="?Mso|mso-|urn:schemas-microsoft-com/i;

/** Whether this HTML came from Word (or Outlook). */
export function isWordHtml(html: string): boolean {
  return WORD_MARKERS.test(html);
}

type ListPara = { level: number; ordered: boolean; inner: string };

const LIST_PARA = /<p\b([^>]*mso-list:\s*l\d+\s+level(\d+)[^>]*)>([\s\S]*?)<\/p>/gi;
// The typed bullet or number: a span marked mso-list:Ignore, holding the
// marker and a span of spaces.
const IGNORE_SPAN = /<span\b[^>]*mso-list:\s*Ignore[^>]*>((?:[^<]|<(?!\/?span\b)[^>]*>|<span\b[^>]*>[^<]*<\/span>)*)<\/span>/i;

const textOf = (html: string) =>
  html
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;|&#160;/g, " ")
    .trim();

/** Spans left holding nothing once the typed marker is gone (Word wraps it in a font span). */
function dropEmptySpans(html: string): string {
  let out = html;
  for (let i = 0; i < 3; i++) out = out.replace(/<span\b[^>]*>\s*<\/span>/gi, "");
  return out;
}

function listParagraph(attrs: string, level: string, inner: string): ListPara {
  const marker = inner.match(IGNORE_SPAN);
  const markerText = marker ? textOf(marker[1] ?? "") : "";
  return {
    level: Math.max(1, Math.min(9, Number(level) || 1)),
    // A number, a letter or a roman numeral followed by . or ) is a numbered list.
    ordered: /^(\d+|[a-z]|[ivxlc]+)[.)]$/i.test(markerText),
    inner: dropEmptySpans(marker ? inner.replace(IGNORE_SPAN, "") : inner).trim(),
  };
}

/** One run of Word list paragraphs as nested HTML lists. */
function nestList(items: ListPara[]): string {
  let html = "";
  const open: { tag: "ul" | "ol"; level: number }[] = [];
  for (const item of items) {
    const tag = item.ordered ? "ol" : "ul";
    // Close lists deeper than this item, and a list of the other kind at its level.
    while (open.length > 0 && (open[open.length - 1]!.level > item.level || (open[open.length - 1]!.level === item.level && open[open.length - 1]!.tag !== tag))) {
      html += `</li></${open.pop()!.tag}>`;
    }
    const top = open[open.length - 1];
    if (top && top.level === item.level) {
      html += `</li><li><p>${item.inner}</p>`;
    } else {
      html += `<${tag}><li><p>${item.inner}</p>`;
      open.push({ tag, level: item.level });
    }
  }
  while (open.length > 0) html += `</li></${open.pop()!.tag}>`;
  return html;
}

/** Word's clipboard HTML as plain HTML the editor reads, with its lists made real. */
export function cleanWordHtml(html: string): string {
  if (!isWordHtml(html)) return html;
  let out = html
    .replace(/<!--\[if[\s\S]*?<!\[endif\]-->/gi, "")
    .replace(/<!\[if[^>]*>|<!\[endif\]>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<xml[\s\S]*?<\/xml>/gi, "")
    .replace(/<\/?o:p[^>]*>/gi, "")
    .replace(/<\/?[ovwm]:[^>]*>/gi, "");

  // Each run of list paragraphs, with only spaces between them, becomes one list.
  const runs: { start: number; end: number; items: ListPara[] }[] = [];
  for (const m of out.matchAll(LIST_PARA)) {
    const item = listParagraph(m[1] ?? "", m[2] ?? "1", m[3] ?? "");
    const start = m.index ?? 0;
    const end = start + m[0].length;
    const last = runs[runs.length - 1];
    if (last && /^\s*$/.test(out.slice(last.end, start))) {
      last.items.push(item);
      last.end = end;
    } else {
      runs.push({ start, end, items: [item] });
    }
  }
  for (const run of runs.reverse()) {
    out = out.slice(0, run.start) + nestList(run.items) + out.slice(run.end);
  }
  return out;
}
