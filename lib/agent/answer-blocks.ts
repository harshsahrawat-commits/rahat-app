/**
 * Rahat's answer as the bar draws it: paragraphs, and a list where Rahat
 * wrote one ("- Aarav Mehta, 4 days"), with words it put in **bold** kept
 * bold. Rahat is told to write plain sentences, with a list only where it
 * helps (briefing.ts, RAHAT_RULES), so this reads only that much of
 * Markdown: anything else (a heading's #, a table) shows as the words it is,
 * never as markup, and nothing in an answer becomes a link or HTML.
 *
 * Pure: the bar and, later, the panel and "Your chats" draw from it.
 */

export type Run = { text: string; bold: boolean };
export type Block = { type: "p"; runs: Run[] } | { type: "ul" | "ol"; items: Run[][] };

const BULLET = /^\s*[-*•]\s+(.*)$/;
const NUMBERED = /^\s*\d{1,3}[.)]\s+(.*)$/;

/** A line's words, split where ** opens and closes bold; an unclosed ** stays as written. */
export function runsOf(line: string): Run[] {
  const parts = line.split("**");
  if (parts.length % 2 === 0) return [{ text: line, bold: false }];
  return parts.map((text, i) => ({ text, bold: i % 2 === 1 })).filter((r) => r.text.length > 0);
}

export function answerBlocks(text: string): Block[] {
  const blocks: Block[] = [];
  let para: string[] = [];
  const endPara = () => {
    if (para.length > 0) blocks.push({ type: "p", runs: runsOf(para.join(" ")) });
    para = [];
  };
  for (const raw of text.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trimEnd();
    const bullet = BULLET.exec(line);
    const numbered = bullet ? null : NUMBERED.exec(line);
    const item = bullet ?? numbered;
    if (item) {
      endPara();
      const type = bullet ? "ul" : "ol";
      const last = blocks[blocks.length - 1];
      if (last && last.type === type) last.items.push(runsOf(item[1]));
      else blocks.push({ type, items: [runsOf(item[1])] });
    } else if (line.trim().length === 0) {
      endPara();
    } else {
      para.push(line.trim());
    }
  }
  endPara();
  return blocks;
}
