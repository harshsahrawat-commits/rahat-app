import { describe, expect, it } from "vitest";
import Anthropic from "@anthropic-ai/sdk";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { testLimit } from "@/lib/test-time";
import { bankPasses, checkCase, NOTE_LINES_BANK, type BankCheck } from "./note-lines-bank";
import { claudeNoteLines, noteForLines, standInNoteLines, type NoteLinesClaude } from "./note-lines";

/**
 * The paid run of Rahat's lines over the bank of notes and wrong guesses
 * (./note-lines-bank.ts): every note through Sonnet 5.5 at medium, the
 * kept lines checked, and a report for the owner beside the gate (no wrong
 * guess shown, 18 of 20 notes met).
 *
 * SKIPPED BY DEFAULT: it calls Anthropic with a real key. Run it by hand,
 * with the key in .env.local or loaded into the shell:
 *
 *   npm run note-lines:bank
 *
 * NOTE_LINES_STAND_IN=1 runs the stand-in and spends nothing. NOTE_LINES_OUT
 * names the report's folder (default ~/Desktop/Rahat race/note-lines-<date>).
 * Expected cost: about US$0.01 a note, so about US$0.20 a run.
 */

const SKIP = process.env.SKIP_NOTE_LINES !== "0";
const STAND_IN = process.env.NOTE_LINES_STAND_IN === "1";
const TODAY = new Date().toISOString().slice(0, 10);
const OUT = resolve(process.env.NOTE_LINES_OUT ?? join(homedir(), "Desktop", "Rahat race", `note-lines-${TODAY}`));

describe.skipIf(SKIP)("Rahat's lines over the bank of notes (live, costs a little)", () => {
  it("reads every note and writes the report", { timeout: testLimit(30 * 60_000) }, async () => {
    const reader = STAND_IN ? standInNoteLines() : claudeNoteLines(new Anthropic() as unknown as NoteLinesClaude);
    const checks: (BankCheck & { dropped: number })[] = [];
    let usd = 0;
    for (const c of NOTE_LINES_BANK) {
      const read = await reader.read(noteForLines({ writer_name: c.writer, body: c.note }));
      usd += read.usd;
      checks.push({ ...checkCase(c, read.lines), dropped: read.dropped });
    }
    const gate = bankPasses(checks);
    mkdirSync(OUT, { recursive: true });
    const rows = checks.map(
      (c) => `| ${c.id} | ${c.lines.join(" / ") || "(none)"} | ${c.mustMet ? "met" : "MISSED"} | ${c.neverHit.join(", ") || "none"} | ${c.dropped} |`,
    );
    writeFileSync(
      join(OUT, "report.md"),
      [
        `# Rahat's lines over the bank, ${TODAY} (${reader.id})`,
        "",
        `Gate: ${gate.passes ? "PASSES" : "FAILS"}. Wrong guesses shown on ${gate.neverShown} notes; ${gate.mustMet} of ${gate.of} notes met. Cost US$${usd.toFixed(3)}.`,
        "",
        "| Note | Lines kept | Said what it must | Wrong guesses shown | Lines the code dropped |",
        "| --- | --- | --- | --- | --- |",
        ...rows,
        "",
      ].join("\n"),
    );
    writeFileSync(join(OUT, "answers.json"), JSON.stringify({ reader: reader.id, usd, gate, checks }, null, 2));
    console.log(
      `note lines bank: ${gate.passes ? "passes" : "fails"}, ${gate.mustMet}/${gate.of} met, ${gate.neverShown} with a wrong guess, US$${usd.toFixed(3)}; report in ${OUT}`,
    );
    expect(checks).toHaveLength(NOTE_LINES_BANK.length);
  });
});
