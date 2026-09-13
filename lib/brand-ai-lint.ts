/**
 * Brand guard: every "AI" in customer-facing copy must be deliberate — marked.
 *
 * The rule (Harsh's ruling, 2026-07-25, echoed in CLAUDE.md): customer-facing
 * copy MAY say "AI" wherever the infrastructure genuinely backs the claim. The
 * test is truthfulness, not avoidance. What is never allowed is describing a
 * capability Rahat has not built.
 *
 * Truthfulness is not mechanically checkable; deliberateness is. So this module
 * enforces the checkable half: a standalone "AI" (or "A.I.") in the marketing
 * site or in product UI a teacher can read must carry the `brand-ai-allow`
 * marker. The marker IS the proof of deliberateness — it says a human weighed
 * this claim against what Rahat actually ships and stands behind it. An
 * unmarked "AI" fails CI not because the word is forbidden, but because nobody
 * has attested that the infrastructure backs it, and an unattested claim is how
 * copy drifts into overclaiming.
 *
 * In the same spirit as `checkVoice` in `lib/draft-parent-remark-voice.ts`:
 * pure, deterministic, unit-tested, and reused by the repo-scan test
 * (`lib/brand-ai-lint.test.ts`) that fails CI on a violation. It deliberately
 * does NOT judge tone, positioning, or whether the claim is actually true —
 * only whether a human marked it as considered.
 *
 * What it scans (per file): the *displayed* copy only —
 *   - JSX text nodes (the text between `>` and `<`), and
 *   - string + template-literal contents,
 * with code-only contexts removed first (comments, imports, and structural
 * attribute values like className / href / src / id / key — see CODE_ATTRS).
 *
 * What it must NOT flag (the correctness bar):
 *   - any word that merely CONTAINS the letters "ai" — available, email,
 *     detail, maintain, fail, main, chair, captain, again, said, training,
 *     await, obtained, Mumbai, … — because we only match a word-boundaried
 *     "AI" / "A.I.".
 *   - identifiers, imports, comments (handled by the extraction pass).
 *
 * Marking a deliberate mention: either put the marker in a comment on the same
 * line —
 *     const h = "AI that knows the school"; // brand-ai-allow: the extraction
 *                                           // pipeline genuinely runs it
 * (in JSX, the same marker inside a braced block comment after the text) — or
 * add a normalized line to ALLOWLIST in `lib/brand-ai-allowlist.ts` for copy
 * that cannot carry an inline comment. Either way, state the reason: the
 * marker without a justification is a rubber stamp, not an attestation.
 */

export type AiCopyHit = {
  /** repo-relative file path, filled in by the caller (the scan test). */
  file: string;
  /** 1-based line number. */
  line: number;
  /** the exact matched token, e.g. "AI" or "A.I." */
  match: string;
  /** the trimmed source line, for a readable failure message. */
  text: string;
};

/**
 * Inline attestation marker. Put it as a comment on the SAME line as the copy
 * to record that this "AI" mention is deliberate and the infrastructure backs
 * it. Always give the reason alongside it. The name is historical — it reads as
 * an opt-out, but under the current rule it is the normal way to ship an "AI"
 * claim, not a rare exception.
 */
export const ALLOW_MARKER = "brand-ai-allow";

/**
 * Word-boundaried "AI" or "A.I." (also "A.I", "AI."), case-insensitive.
 *
 * `\b` on each side is what keeps `email`, `detail`, `await`, `Mumbai`, … out:
 * the regex only fires when the A and I are not flanked by other word chars.
 * The optional dots cover the spelled-with-periods form "A.I.". We do NOT use
 * the global flag on the shared instance (lastIndex statefulness); callers that
 * need every hit on a line construct their own global copy below.
 */
const AI_TOKEN_SOURCE = "\\bA\\.?I\\.?\\b";

/**
 * Attribute names whose string value is structural code, never displayed prose.
 * `aria-*` is intentionally absent: aria-label / aria-description ARE read aloud
 * to users, so they stay in scope.
 */
const CODE_ATTRS = [
  "classname",
  "class",
  "href",
  "src",
  "srcset",
  "id",
  "key",
  "rel",
  "type",
  "htmlfor",
  "name",
  "role",
  "as",
  "to",
  "path",
  "d", // svg path data
  "viewbox",
  "fill",
  "stroke",
  "datatestid",
  "data-testid",
];

/**
 * Strip the parts of a source file that are never displayed to a user:
 *   - block comments  / * ... * /  (across lines)
 *   - line comments   // ...
 *   - whole import / export-from lines (module specifiers)
 *   - structural attribute VALUES (className="…", href="…", …)
 *
 * Returns an array of lines (1:1 with the input lines so line numbers survive),
 * each blanked where code-only content used to be. We blank rather than delete
 * so a multi-line block comment doesn't shift every line number after it.
 */
function blankCodeOnlyContent(source: string): string[] {
  // 1) Remove block comments, preserving newline count so line numbers hold.
  const withoutBlockComments = source.replace(/\/\*[\s\S]*?\*\//g, (m) =>
    m.replace(/[^\n]/g, " "),
  );

  const lines = withoutBlockComments.split("\n");

  return lines.map((rawLine) => {
    let line = rawLine;

    // 2) Drop line comments. (Good enough for our copy files — we don't try to
    //    parse "//" inside a string, which would be a URL anyway and is handled
    //    by the import/attr passes. Worst case this blanks a real "// AI" note,
    //    which is a comment and correctly out of scope.)
    const lineCommentAt = line.indexOf("//");
    if (lineCommentAt !== -1) {
      line = line.slice(0, lineCommentAt);
    }

    // 3) Whole import / export-from / require lines are module specifiers.
    if (
      /^\s*import\b/.test(line) ||
      /^\s*export\b[^;]*\bfrom\b/.test(line) ||
      /\brequire\s*\(/.test(line)
    ) {
      return "";
    }

    // 4) Blank structural attribute values: className="…", href={`…`}, key="…".
    //    Covers both quote styles. Leaves displayed JSX text and prose strings.
    for (const attr of CODE_ATTRS) {
      const re = new RegExp(
        `\\b${attr.replace(/[-]/g, "\\-")}\\s*=\\s*(["'\`])(?:\\\\.|(?!\\1).)*\\1`,
        "gi",
      );
      line = line.replace(re, (m) => m.replace(/[^\s=]/g, " "));
    }

    return line;
  });
}

/**
 * Find every UNMARKED standalone "AI" / "A.I." in the *displayed* copy of one
 * file. A hit is a mention nobody has attested to, not a forbidden word.
 *
 * `filePath` is only used to label hits; the scan test passes the
 * repo-relative path. The allowlist set holds normalized lines (see
 * `normalizeAllowlistLine`) that carry an out-of-line attestation and so
 * should not fail the build.
 */
export function findAiCopy(
  source: string,
  filePath: string,
  allowlist: ReadonlySet<string> = new Set(),
): AiCopyHit[] {
  const hits: AiCopyHit[] = [];
  const scanLines = blankCodeOnlyContent(source);
  const rawLines = source.split("\n");

  for (let i = 0; i < scanLines.length; i++) {
    const scanLine = scanLines[i];
    const rawLine = rawLines[i] ?? "";

    if (!scanLine) continue;

    // Inline attestation on the original line.
    if (rawLine.includes(ALLOW_MARKER)) continue;

    // Attested whole line (normalized), via lib/brand-ai-allowlist.ts.
    if (allowlist.has(normalizeAllowlistLine(rawLine))) continue;

    const re = new RegExp(AI_TOKEN_SOURCE, "gi");
    let m: RegExpExecArray | null;
    while ((m = re.exec(scanLine)) !== null) {
      hits.push({
        file: filePath,
        line: i + 1,
        match: m[0],
        text: rawLine.trim(),
      });
      // Guard against a zero-width match looping forever (can't happen with
      // this pattern, but cheap insurance).
      if (m.index === re.lastIndex) re.lastIndex++;
    }
  }

  return hits;
}

/**
 * Normalize a source line for allowlist comparison: collapse whitespace and
 * trim. Keeps the allowlist resilient to reformatting/indentation churn while
 * still being an exact, intentional attestation (not a substring match).
 */
export function normalizeAllowlistLine(line: string): string {
  return line.replace(/\s+/g, " ").trim();
}
