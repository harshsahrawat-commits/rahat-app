import type { OcrBox, OcrWord } from "@/lib/ingestion/ocr";

/**
 * A field's provenance: the region of the page its value was read from. `page`
 * is 1-based; `box` is a normalized 0..1 rectangle (the union of the cited OCR
 * word-boxes). Stored under `documents.extraction.fields[field].source_region`
 * and consumed in two places: the exceptions queue crops it so the clerk sees
 * each doubted value beside the exact scan region it came from
 * (`app/[school]/tasks/ScanCrop.tsx`, old repository PR #156), and the commit-time fidelity
 * check blind-re-OCRs the same regions (`lib/ingestion/crop-fidelity.ts`).
 */
export type SourceRegion = { page: number; box: OcrBox };

/** Collect the OCR words a set of token ids point at, dropping ids that are out
 * of range or malformed. Token ids are indices into the `ocr.words` array. */
export function citedWords(words: OcrWord[], tokenIds: number[]): OcrWord[] {
  const out: OcrWord[] = [];
  for (const id of tokenIds) {
    if (Number.isInteger(id) && id >= 0 && id < words.length) {
      out.push(words[id]!);
    }
  }
  return out;
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/**
 * Map the OCR token ids the model cited for a field back to their word-boxes and
 * union them into ONE rectangle on ONE page — the field's `source_region`.
 *
 * This is the whole point of citing tokens rather than asking the model for
 * pixel coordinates (which vision models get wrong): the geometry comes entirely
 * from Google's own word-boxes, so it's exact by construction. Pure arithmetic,
 * no model, no I/O.
 *
 * When the cited tokens span multiple pages we keep the page with the most cited
 * tokens (ties break to the lowest page number) and union only that page's
 * boxes, so a region is always a single rectangle you can crop. Returns null
 * when no cited token resolves — the caller treats that as "no provenance".
 */
export function resolveSourceRegion(
  words: OcrWord[],
  tokenIds: number[],
): SourceRegion | null {
  const cited = citedWords(words, tokenIds);
  if (cited.length === 0) return null;

  // Pick the dominant page (most cited tokens; tie → lowest page number).
  const perPage = new Map<number, OcrWord[]>();
  for (const w of cited) {
    const list = perPage.get(w.page);
    if (list) list.push(w);
    else perPage.set(w.page, [w]);
  }
  let page = Infinity;
  let best: OcrWord[] = [];
  for (const [p, list] of perPage) {
    if (list.length > best.length || (list.length === best.length && p < page)) {
      page = p;
      best = list;
    }
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const { box } of best) {
    minX = Math.min(minX, box.x);
    minY = Math.min(minY, box.y);
    maxX = Math.max(maxX, box.x + box.w);
    maxY = Math.max(maxY, box.y + box.h);
  }

  const x = clamp01(minX);
  const y = clamp01(minY);
  return {
    page,
    box: { x, y, w: clamp01(maxX) - x, h: clamp01(maxY) - y },
  };
}

/** Reduce a string to its bare alphanumeric content, unicode-aware (so
 * Devanagari names survive) — spaces, slashes, hyphens, honorific dots all drop.
 * "12/05/2014" → "12052014"; "S/o Suresh Kumar" → "sosureshkumar". */
function normalize(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

/** True when `needle` occurs in `haystack` as a COMPLETE digit run: at some
 * position whose neighbour on each side is a non-digit or the string edge. This
 * stops a 10-digit mobile from "grounding" against a 12-digit token that merely
 * contains it, while still accepting a number that is its own token or the
 * exact join of adjacent cited tokens. */
function containsDigitRun(haystack: string, needle: string): boolean {
  let from = 0;
  for (;;) {
    const idx = haystack.indexOf(needle, from);
    if (idx === -1) return false;
    const before = idx === 0 ? "" : haystack[idx - 1]!;
    const after = idx + needle.length >= haystack.length ? "" : haystack[idx + needle.length]!;
    if (!/\d/.test(before) && !/\d/.test(after)) return true;
    from = idx + 1;
  }
}

/** A valid Indian mobile: exactly 10 digits starting 6-9. This is the twin of
 * the mobile check in `fields.ts` (`passesFormat`), duplicated on purpose — a
 * local constant avoids importing `passesFormat`, which would create an import
 * cycle (`fields.ts` already imports from this file). Keep the two in sync. */
const MOBILE_RE = /^[6-9]\d{9}$/;

/**
 * The candidate ASCII-digit runs inside one token's text, for rule 2 of the
 * digit-run gate. A LETTER (`\p{L}`) or a non-ASCII digit (a `\p{N}` outside
 * `[0-9]`) is an evidence BOUNDARY: deleting one from BETWEEN two digits would
 * manufacture adjacency OCR never saw — a digit misread as "A" ("098765A43210")
 * or a Devanagari digit mid-number ("598765२43210") must break the run, not be
 * silently dropped. So the text is SPLIT on those boundaries first. Within each
 * segment only true separators (whitespace, `\p{P}`, `\p{S}` — the comma/slash a
 * form prints between two numbers) are stripped; a segment that is then pure
 * ASCII digits is a candidate run. One token can yield several (a printed label
 * glued onto the front, e.g. "MOBILE9876543210,…", splits cleanly off).
 */
function digitSequences(text: string): string[] {
  const out: string[] = [];
  for (const segment of text.split(/(?:\p{L}|(?![0-9])\p{N})+/u)) {
    const digits = segment.replace(/[\s\p{P}\p{S}]/gu, "");
    if (/^\d+$/.test(digits)) out.push(digits);
  }
  return out;
}

/** True when `s` is empty or a concatenation of number blocks, each an optional
 * dialing prefix (`"0"` / `"91"` / `"091"`) followed by a `MOBILE_RE` match.
 * Backtracks over the prefix choice so a bare mobile that itself starts "91"
 * (e.g. "91…") is not miscut by greedily stripping a "91" prefix. This is the
 * "everything after the needle is more whole cell-aligned numbers" side of the
 * merged-cell test in {@link isValueGroundedInTokens}. */
function suffixIsMobileBlocks(s: string): boolean {
  if (s === "") return true;
  for (const prefix of ["", "0", "91", "091"]) {
    if (!s.startsWith(prefix)) continue;
    const block = s.slice(prefix.length, prefix.length + 10);
    if (MOBILE_RE.test(block) && suffixIsMobileBlocks(s.slice(prefix.length + 10))) {
      return true;
    }
  }
  return false;
}

/**
 * Rule 2 of the digit-run gate: does a valid mobile `needle` sit cell-aligned at
 * the FRONT of one longer single token `digits` (the token's text reduced to
 * bare digits)? Google OCR merges adjacent form cells into one token, so a real,
 * on-page mobile can land inside a >10-digit blob. It grounds only when the blob
 * decomposes as a whole number, never as a mobile carved out of a longer id:
 * - **prefix/suffix**: the needle occurs at offset k where the prefix `D[0..k)`
 *   is one of `""` / `"0"` / `"91"` / `"091"` (an optional dialing prefix) AND
 *   the suffix `D[k+10..]` is empty or more mobile blocks (the merged
 *   father+mother cell, including a 0-prefixed second number); OR
 * - **stray leading digit**: an 11-digit token with the needle at k===1 (a
 *   single junk/misread digit before an otherwise complete trailing mobile).
 *
 * Deliberately asymmetric: only a LEADING stray is admitted. A needle at k===0
 * of an 11/12-digit token whose suffix is junk ("98765432109",
 * "987654321099") is still rejected — that is old repository PR #166's core case (a mobile
 * carved off the front of a longer Aadhaar/account number).
 */
function groundsAsMergedMobile(needle: string, digits: string): boolean {
  if (digits.length <= 10) return false;
  let from = 0;
  for (;;) {
    const k = digits.indexOf(needle, from);
    if (k === -1) return false;
    const prefix = digits.slice(0, k);
    if (
      (prefix === "" || prefix === "0" || prefix === "91" || prefix === "091") &&
      suffixIsMobileBlocks(digits.slice(k + needle.length))
    ) {
      return true;
    }
    if (digits.length === 11 && k === 1) return true;
    from = k + 1;
  }
}

/**
 * The grounding gate — the load-bearing anti-hallucination check.
 *
 * Is `value` actually present in the text of the tokens the model *claimed* it
 * read from? This is strictly stronger than "does the value appear somewhere in
 * the full OCR text": on a dense admission form a father's name lifted from the
 * MOTHER's cell appears on the page (so a whole-text substring check passes) but
 * is NOT in the cell the model cited (so this fails) — exactly the silent
 * wrong-cell transposition that most endangers a child's identity record.
 *
 * Both sides are normalized to bare alphanumerics before comparison, so
 * tokenization and punctuation differences ("Suresh Kumar" as one token vs two,
 * "12/05/2014" vs "12-05-2014") don't cause false negatives. Returns false when
 * there's nothing to stand on (empty value, no resolvable cited tokens).
 *
 * For an ALL-DIGIT value (a mobile, or a purely-numeric admission number) the
 * plain substring test is too loose — normalization concatenates the cited
 * tokens with no separator, so a 10-digit mobile would ground against a longer
 * token that merely contains it (e.g. "9876543210" inside "987654321099"), and
 * digit fragments could assemble a value across a numeric boundary. Such values
 * must appear as a complete digit run instead. Values carrying any letter keep
 * the plain-substring rule — the no-separator concatenation legitimately joins
 * name and alphanumeric-admission tokens.
 *
 * Rule 2 (the merged-cell exception, mobiles only): Google OCR sometimes fuses
 * two adjacent form cells into ONE token, so a correct, on-page, format-valid
 * mobile ends up buried inside a longer single token — a 20-digit blob that is
 * the father's number followed by the mother's, or an 11-digit blob that is a
 * stray "0"/misread digit followed by the number. A digit-run check rejects all
 * of these even though the value is genuinely present and cell-aligned. So when
 * the needle passes {@link MOBILE_RE}, a SINGLE cited token whose digit content
 * is >10 long and decomposes into whole cell-aligned mobile numbers with the
 * needle at its front also grounds (see {@link groundsAsMergedMobile}). The
 * decomposition is what proves the needle is a whole cell, not a mobile carved
 * out of a longer id — old repository PR #166's core rejection ("987654321099") still fails.
 * Note the honest asymmetry this creates: a single merged blob grounds, but the
 * same two numbers cited as SEPARATE co-cited tokens do NOT (no one token is
 * >10 digits, and their no-separator join breaks each one's complete run) — the
 * separate-token case keeps old repository PR #166's attribution-doubt routing, because there
 * the model actually cited two distinct cells for one value.
 *
 * That digit-run rule is right for EXTRACTION grounding ("does the value trace
 * to the CITED tokens as a complete run?"). The `requireDigitRun: false` option
 * is retained for any caller that hands in a deliberately-concatenated
 * multi-field haystack and only wants a soft PRESENCE signal (plain substring)
 * for all-digit values too, where one field's digits legitimately abut
 * another's. (Crop-fidelity USED to be that caller via its old stitched-strip
 * re-OCR; the blind per-crop arbiter that replaced it reads each field from its
 * OWN crop, so it uses the strict default again — the option is currently
 * exercised only by this file's tests.) The default is `true`, so extraction
 * grounding keeps the strict rule.
 */
export function isValueGroundedInTokens(
  words: OcrWord[],
  tokenIds: number[],
  value: string | null,
  opts: { requireDigitRun?: boolean } = {},
): boolean {
  if (!value) return false;
  const needle = normalize(value);
  if (needle === "") return false;

  const cited = citedWords(words, tokenIds);
  const haystack = normalize(cited.map((w) => w.text).join(""));
  const requireDigitRun = opts.requireDigitRun ?? true;
  if (requireDigitRun && /^\d+$/.test(needle)) {
    if (containsDigitRun(haystack, needle)) return true;
    // Rule 2 (mobiles only): a valid mobile fused into one longer token by an
    // OCR cell-merge still grounds when that single token decomposes into whole
    // cell-aligned numbers with the needle at its front. Examined per single
    // token (never the join), so separate co-cited numbers stay ungrounded.
    if (MOBILE_RE.test(needle)) {
      for (const w of cited) {
        for (const digits of digitSequences(w.text)) {
          if (groundsAsMergedMobile(needle, digits)) return true;
        }
      }
    }
    return false;
  }
  return haystack.includes(needle);
}

const MONTH_NAMES = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
] as const;

/** Map a word to a month number when it IS a month name or a leading
 * abbreviation of one ("oct", "sept"). At least three letters, so a stray "ma"
 * or a name like "Maya" (longer than "may") can never read as a month. */
function monthFromWord(word: string): number | null {
  if (word.length < 3) return null;
  const idx = MONTH_NAMES.findIndex((name) => name.startsWith(word));
  return idx === -1 ? null : idx + 1;
}

/** True calendar validation via a UTC round-trip — "31 November" must fail,
 * not roll over to December 1. */
function validDate(year: number, month: number, day: number): boolean {
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day
  );
}

const isoOf = (year: number, month: number, day: number) =>
  `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

/**
 * Every calendar date a stretch of form text could plausibly be spelling.
 *
 * The text is reduced to runs of digits and letters, then scanned in windows of
 * three: `31 october 2017`, `october 31 2017`, `12/05/2014` (both day-first and
 * month-first readings — Indian forms are day-first, but grounding only asks
 * whether the model's date is CONSISTENT with the tokens, so the ambiguous
 * numeric case admits either), and ISO `2014-05-12`. A four-digit year is
 * required: two-digit years are too easy to counterfeit out of stray digits for
 * a gate whose job is catching fabrication.
 */
function candidateDates(text: string): Set<string> {
  const out = new Set<string>();
  const parts = text.toLowerCase().match(/\d+|\p{L}+/gu) ?? [];

  const add = (year: number, month: number, day: number) => {
    if (validDate(year, month, day)) out.add(isoOf(year, month, day));
  };

  for (let i = 0; i + 2 < parts.length; i++) {
    const [a, b, c] = [parts[i]!, parts[i + 1]!, parts[i + 2]!];
    const aNum = /^\d+$/.test(a) ? Number(a) : null;
    const bNum = /^\d+$/.test(b) ? Number(b) : null;
    const cNum = /^\d+$/.test(c) ? Number(c) : null;

    // 31 october 2017 / october 31 2017
    const bMonth = bNum === null ? monthFromWord(b) : null;
    const aMonth = aNum === null ? monthFromWord(a) : null;
    if (aNum !== null && a.length <= 2 && bMonth !== null && c.length === 4 && cNum !== null) {
      add(cNum, bMonth, aNum);
    }
    if (aMonth !== null && bNum !== null && b.length <= 2 && c.length === 4 && cNum !== null) {
      add(cNum, aMonth, bNum);
    }

    // 12/05/2014 — day-first and month-first readings
    if (
      aNum !== null && a.length <= 2 &&
      bNum !== null && b.length <= 2 &&
      cNum !== null && c.length === 4
    ) {
      add(cNum, bNum, aNum);
      add(cNum, aNum, bNum);
    }

    // 2014-05-12
    if (
      aNum !== null && a.length === 4 &&
      bNum !== null && b.length <= 2 &&
      cNum !== null && c.length <= 2
    ) {
      add(aNum, bNum, cNum);
    }
  }

  return out;
}

/**
 * The date-aware companion to {@link isValueGroundedInTokens}, for the one
 * field where the two sides legitimately disagree in FORM: the model is
 * prompted to return date_of_birth as ISO, but the form (and so the cited
 * tokens) writes "12/05/2014" or "31 OCTOBER 2017". A bare substring
 * comparison can never pass for a converted date, which false-flagged every
 * real DOB and would have taught reviewers to ignore the flag.
 *
 * Takes only ISO values (as-written values stay the plain gate's job), parses
 * the cited tokens' text as candidate calendar dates, and passes when the
 * model's date is one of them — so "same date, different spelling" grounds,
 * while a date the tokens don't spell is still caught as fabrication.
 */
export function isDateGroundedInTokens(
  words: OcrWord[],
  tokenIds: number[],
  value: string | null,
): boolean {
  if (!value) return false;
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!iso) return false;

  const text = citedWords(words, tokenIds)
    .map((w) => w.text)
    .join(" ");
  return candidateDates(text).has(`${iso[1]}-${iso[2]}-${iso[3]}`);
}
