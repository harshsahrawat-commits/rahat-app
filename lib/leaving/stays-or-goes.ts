/**
 * What stays and what goes once a child has left for the school's time: the
 * table "Stays or goes" in docs/leavers-details.md, one line for each table
 * that holds something about a child or his family (the owner, 22 December
 * 2026: report cards, marks, issued documents and fee receipts stay; health
 * details, staff notes, messages with the family and daily attendance go).
 * The document is the list, so the owner, a builder and the reviewer read the
 * same one the check reads, and the deletion is built from it.
 *
 * tablesNotSaid() is the check: a new table that names a child or a family,
 * read from supabase/migrations by schema-people.ts, fails `npm test` until
 * its line is written, so that nothing about a child is kept only because
 * nobody thought of it. staysOrGoesProblems() keeps the list true the other
 * way. A table that points only at another table's row (a message at its
 * conversation, a receipt's line at its payment) goes or stays with that row
 * and has no line of its own.
 *
 * Pure: the caller reads the files.
 */

import { personColumns, type Tables } from "./schema-people";

/** `part`: some of the row stays and some goes. `waits`: the owner has not said yet; the line names the issue. */
export const AFTER_RULES = ["stays", "goes", "part", "waits"] as const;

export type StaysOrGoesRow = { table: string; rule: string; what: string; decided: string };

const HEADING = "## Stays or goes";
const HEADER = ["Table", "After the school's time", "What stays or goes", "Decided"];

function cells(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((c) => c.trim());
}

/** The lines of the list, read from the document. Throws when the heading or the table is not there. */
export function readStaysOrGoes(markdown: string): StaysOrGoesRow[] {
  const lines = markdown.split(/\r?\n/);
  const start = lines.indexOf(HEADING);
  if (start === -1) throw new Error(`docs/leavers-details.md has no '${HEADING}' heading`);
  const header = lines.findIndex((l, i) => i > start && l.startsWith("|"));
  if (header === -1 || cells(lines[header]!).join("|") !== HEADER.join("|")) {
    throw new Error(`the list must start with the columns ${HEADER.join(", ")}`);
  }
  const rows: StaysOrGoesRow[] = [];
  for (const line of lines.slice(header + 2)) {
    if (!line.startsWith("|")) break;
    const [table = "", rule = "", what = "", decided = ""] = cells(line);
    rows.push({ table, rule, what, decided });
  }
  return rows;
}

/** The two tables that are a child and a parent themselves, which no column of theirs names. */
const THEMSELVES = ["students", "guardians"];

/** Every table that holds something about a child or his family, in name order. */
export function tablesAboutChildren(tables: Tables): string[] {
  const named = personColumns(tables)
    .filter((l) => l.who === "child" || l.who === "family" || l.who === "several")
    .map((l) => l.table);
  return [...new Set([...THEMSELVES.filter((t) => tables.has(`public.${t}`)), ...named])].sort();
}

/** The tables about a child or his family that the list does not speak of: each fails the check until it does. */
export function tablesNotSaid(tables: Tables, list: readonly StaysOrGoesRow[]): string[] {
  const listed = new Set(list.map((r) => r.table));
  return tablesAboutChildren(tables).filter((t) => !listed.has(t));
}

/** What is wrong with the list's lines, in their order; an empty list means every line is sound. */
export function staysOrGoesProblems(list: readonly StaysOrGoesRow[], tables: Tables): string[] {
  const about = new Set(tablesAboutChildren(tables));
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const { table, rule, what, decided } of list) {
    if (seen.has(table)) {
      problems.push(`${table}: listed twice`);
      continue;
    }
    seen.add(table);
    if (!(AFTER_RULES as readonly string[]).includes(rule)) problems.push(`${table}: '${rule}' is not one of ${AFTER_RULES.join(", ")}`);
    if (!what) problems.push(`${table}: say what stays or goes`);
    if (!decided) problems.push(`${table}: say who decided`);
    else if (rule === "waits" && !/#\d+/.test(decided)) {
      problems.push(`${table}: a line that waits names the issue that settles it, such as #1715`);
    }
    if (!tables.has(`public.${table}`)) problems.push(`${table}: no such table in supabase/migrations`);
    else if (!about.has(table)) problems.push(`${table}: this table names no child or family`);
  }
  return problems;
}
