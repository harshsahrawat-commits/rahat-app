/**
 * The header every Markdown file in docs/ starts with, and its checker.
 *
 * The header lets an agent or a new person decide from the first six lines
 * whether a document matters to the task, and whether it can still be
 * trusted: what it is for, when to read it, whether it describes Rahat as it
 * is (living) or work still to do (plan, deleted when the work is done), and
 * the date and commit at which someone last checked it against the code.
 *
 *     ---
 *     purpose: How Rahat models a school
 *     read_when: Changing sessions, Classes, Sections or teaching groups
 *     kind: living
 *     verified: 2026-10-01 at e8a220d
 *     ---
 *
 * A plan adds `delete_when`, the condition that finishes it. The rules are in
 * CLAUDE.md, "Documenting the work"; `lib/docs-front-matter.test.ts` runs this
 * checker over every tracked docs/ file, so `npm test` fails on a missing or
 * malformed header.
 *
 * Values are plain one-line text. The parser accepts only that flat subset of
 * YAML, and refuses what a real YAML parser would read differently (a colon
 * followed by a space, " #", or a leading quote or symbol), so the header
 * GitHub renders is the header this checker read.
 */

export const DOC_KINDS = ["living", "plan"] as const;
export type DocKind = (typeof DOC_KINDS)[number];

/** The keys a header may carry, in the order they are written. */
export const HEADER_KEYS = ["purpose", "read_when", "kind", "delete_when", "verified"] as const;
type HeaderKey = (typeof HEADER_KEYS)[number];

/** `2026-10-01 at e8a220d`: the date checked, and the commit checked against. */
export const VERIFIED_RE = /^(\d{4})-(\d{2})-(\d{2}) at [0-9a-f]{7,40}$/;

/** Characters YAML would treat as syntax at the start of a plain value. */
const UNSAFE_START_RE = /^[-?:,[\]{}#&*!|>'"%@`]/;

/**
 * Read the header block at the very top of a Markdown source. Returns the
 * key/value pairs, or the problems that stop it being read.
 */
export function parseFrontMatter(
  source: string,
): { fields: Record<string, string>; problems: string[] } {
  const lines = source.replace(/^﻿/, "").split(/\r?\n/);
  if (lines[0] !== "---") {
    return { fields: {}, problems: ["the file does not start with a '---' header line"] };
  }
  const end = lines.indexOf("---", 1);
  if (end === -1) {
    return { fields: {}, problems: ["the header has no closing '---' line"] };
  }

  const fields: Record<string, string> = {};
  const problems: string[] = [];
  for (const [i, line] of lines.slice(1, end).entries()) {
    const at = `header line ${i + 2}`;
    const match = /^([a-z_]+): (.*)$/.exec(line);
    if (!match) {
      problems.push(`${at} is not 'key: value' on one line: ${JSON.stringify(line)}`);
      continue;
    }
    const [, key, raw] = match;
    const value = raw.trim();
    if (key in fields) problems.push(`${at} repeats '${key}'`);
    if (value === "") problems.push(`${at}: '${key}' is empty`);
    else if (UNSAFE_START_RE.test(value) || value.includes(": ") || value.includes(" #")) {
      problems.push(
        `${at}: '${key}' must be plain text (no leading symbol or quote, no ': ' and no ' #'), so YAML reads it as written`,
      );
    }
    fields[key] = value;
  }
  return { fields, problems };
}

/** Every problem with a docs/ file's header; an empty list means it is valid. */
export function checkDocHeader(source: string): string[] {
  const { fields, problems } = parseFrontMatter(source);
  if (problems.length > 0 && Object.keys(fields).length === 0) return problems;

  for (const key of Object.keys(fields)) {
    if (!(HEADER_KEYS as readonly string[]).includes(key)) {
      problems.push(`unknown key '${key}' (allowed: ${HEADER_KEYS.join(", ")})`);
    }
  }
  const required: HeaderKey[] = ["purpose", "read_when", "kind", "verified"];
  for (const key of required) {
    if (!(key in fields)) problems.push(`missing '${key}'`);
  }

  const kind = fields.kind;
  if (kind !== undefined && !(DOC_KINDS as readonly string[]).includes(kind)) {
    problems.push(`'kind' is '${kind}'; it must be ${DOC_KINDS.join(" or ")}`);
  }
  if (kind === "plan" && !("delete_when" in fields)) {
    problems.push("a plan needs 'delete_when': the condition that finishes it");
  }
  if (kind === "living" && "delete_when" in fields) {
    problems.push("'delete_when' is only for plans; a living document has none");
  }

  const verified = fields.verified;
  if (verified !== undefined) {
    const m = VERIFIED_RE.exec(verified);
    if (!m) {
      problems.push(`'verified' is '${verified}'; write it as 'YYYY-MM-DD at <commit>'`);
    } else {
      const [, y, mo, d] = m.map(Number);
      const date = new Date(Date.UTC(y, mo - 1, d));
      if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) {
        problems.push(`'verified' has no such date: '${verified}'`);
      }
    }
  }
  return problems;
}
