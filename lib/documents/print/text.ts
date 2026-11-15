/**
 * A Rahat document as plain text, for the ".txt" download (the documents'
 * core, pull request 5; docs/documents-plan.md, decision 13): the words,
 * paragraphs and list items, with no formatting. Read straight from Rahat's
 * own JSON, so it needs nothing of the editor.
 *
 * Blocks are separated by a blank line. A bulleted item starts "• ", a
 * numbered one with its number, and a list inside a list is indented by two
 * spaces. A table is one line per row with its cells separated by tabs, so
 * it pastes into a spreadsheet. A field chip is its label in square
 * brackets, as the PDF prints it. The letterhead is the school's name and
 * its lines (lib/documents/look.ts). Pictures, dividers, page breaks, the
 * issue footer's place and signature places leave nothing.
 */

import { letterheadText, type LetterheadView } from "../look";

type Node = { type?: unknown; text?: unknown; attrs?: Record<string, unknown>; content?: unknown };

const kids = (n: Node): Node[] => (Array.isArray(n.content) ? (n.content as Node[]) : []);

/** The words of a run of inline content: text, line breaks and field chips. */
function inline(n: Node): string {
  return kids(n)
    .map((k) => {
      if (k.type === "text") return typeof k.text === "string" ? k.text : "";
      if (k.type === "hardBreak") return "\n";
      if (k.type === "field") return `[${String(k.attrs?.label || k.attrs?.key || "")}]`;
      return "";
    })
    .join("");
}

function list(n: Node, depth: number, lh: LetterheadView | null): string {
  const ordered = n.type === "orderedList";
  const start = Number.isInteger(n.attrs?.start) ? (n.attrs!.start as number) : 1;
  const pad = "  ".repeat(depth);
  const lines: string[] = [];
  kids(n).forEach((item, i) => {
    const marker = ordered ? `${start + i}. ` : "• ";
    const hang = pad + " ".repeat(marker.length);
    let first = true;
    for (const b of kids(item)) {
      if (b.type === "bulletList" || b.type === "orderedList") {
        lines.push(list(b, depth + 1, lh));
        continue;
      }
      for (const line of block(b, depth + 1, lh).split("\n")) {
        lines.push((first ? pad + marker : hang) + line);
        first = false;
      }
    }
  });
  return lines.join("\n");
}

function table(n: Node, lh: LetterheadView | null): string {
  return kids(n)
    .map((row) =>
      kids(row)
        .map((cell) => kids(cell).map((b) => block(b, 0, lh)).filter(Boolean).join(" ").replace(/\s*\n\s*/g, " "))
        .join("\t"),
    )
    .join("\n");
}

function block(n: Node, depth: number, lh: LetterheadView | null): string {
  switch (n.type) {
    case "letterhead":
      return lh ? letterheadText(lh) : "";
    case "paragraph":
    case "heading":
      return inline(n);
    case "bulletList":
    case "orderedList":
      return list(n, depth, lh);
    case "table":
      return table(n, lh);
    default:
      return "";
  }
}

/** The document's plain text; empty when the body is not a document. */
export function documentPlainText(body: unknown, letterhead: LetterheadView | null = null): string {
  if (typeof body !== "object" || body === null || (body as Node).type !== "doc") return "";
  const blocks = kids(body as Node)
    .map((b) => block(b, 0, letterhead))
    .filter((s) => s.trim() !== "");
  return blocks.length ? `${blocks.join("\n\n")}\n` : "";
}
