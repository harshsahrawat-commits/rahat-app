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
 * tablesNotDated() keeps the other promise: nothing is deleted within a year
 * of being written. The database works out the last thing written about a child
 * (child_details_last_written(), migration 20261225150000), and a table whose
 * line says it goes must be read there, or be named in NOTHING_NEW_AFTER with
 * the reason it cannot hold anything new once he has left.
 * hangingTablesNotDated() asks the same of a table that only points at such a
 * row: a comment on a working document is written about him too.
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

/** Tables that go, in full or in part, and that child_details_last_written() does not read, with the reason. */
export const NOTHING_NEW_AFTER: Readonly<Record<string, string>> = {
  child_note_lines: "Rahat's own lines, which repeat notes that are read",
  child_pattern_checks: "Rahat's own nightly look at notes that are read",
  child_patterns: "Rahat's own patterns, drawn from notes that are read",
  family_email_codes: "a code Rahat sent to a parent's own email, which says nothing about him",
  guardians: "a parent's own phone or address, changed later, says nothing about him and goes with his details",
  habit_visits: "someone opening his page writes nothing about him, and the visit goes after 90 days",
  events: "each line repeats a change to a record of its own, whose day counts",
  leaver_details_asked: "the clock's own row, which goes once he is kept or his details have gone",
  students: "his Aadhaar number is taken when he is admitted",
};

/** Tables that hang from one that goes, and that child_details_last_written() does not read, with the reason. */
export const HANGS_WITHOUT_WORDS: Readonly<Record<string, string>> = {
  admission_access: "his family's private code for the form's own page",
  admission_application_documents: "sent with the form, within a day of it",
  child_note_line_wrongs: "a press that says one of Rahat's own lines is wrong",
  child_note_reads: "Rahat's own nightly look at notes that are read",
  child_pattern_hides: "a press that hides one of Rahat's own patterns",
  deck_pictures: "a picture is in the presentation's own words, which are read when saved",
  document_settings: "the school's letterhead and layouts, about no child",
  document_shares: "whom a document is shared with, a press that writes nothing",
  entry_draw_slips: "the school's own draw, which stays with its lists",
  entry_list_entries: "the school's own published list, which stays",
  entry_offer_ends: "how a seat the school offered ended, which stays with its lists",
  entry_twins: "two forms the office tied together for the school's own lists",
  leaver_file_pieces: "passages Rahat copied from a teacher's own files when she left",
  leaver_file_sorts: "where Rahat sorted a teacher's files when she left",
  notice_attachments: "sent with its notice, whose day is read",
  notice_copies: "each member of staff's copy, sent with its notice, whose day is read",
  request_escalations: "Rahat passing an unanswered question up",
  request_standing_answers: "a copy of an answer whose own day is read",
};

const LAST_WRITTEN = /create (?:or replace )?function public\.child_details_last_written\(/g;

/** The tables child_details_last_written() reads, in its newest version. */
function tablesDated(migrations: string): Set<string> {
  const start = [...migrations.matchAll(LAST_WRITTEN)].at(-1)?.index;
  if (start === undefined) throw new Error("supabase/migrations has no child_details_last_written()");
  const body = migrations.slice(start, migrations.indexOf("$$;", start));
  return new Set([...body.matchAll(/\b(?:from|join) public\.([a-z_]+)/g)].map((m) => m[1]!));
}

const goes = (r: StaysOrGoesRow) => r.rule === "goes" || r.rule === "part";

/** The tables whose line says they go, in full or in part, and whose rows the due day does not wait a year for. */
export function tablesNotDated(list: readonly StaysOrGoesRow[], migrations: string, leftOut: Readonly<Record<string, string>> = NOTHING_NEW_AFTER): string[] {
  const read = tablesDated(migrations);
  return list.filter((r) => goes(r) && !read.has(r.table) && !(r.table in leftOut)).map((r) => r.table);
}

/**
 * The tables with no line of their own that hang from one that goes, however far down, and whose rows the due day does
 * not wait a year for, in name order. Whatever names the child himself has a line, so `students` is not followed.
 */
export function hangingTablesNotDated(
  tables: Tables,
  list: readonly StaysOrGoesRow[],
  migrations: string,
  leftOut: Readonly<Record<string, string>> = HANGS_WITHOUT_WORDS,
): string[] {
  const read = tablesDated(migrations);
  const listed = new Set(list.map((r) => r.table));
  const going = new Set(list.filter((r) => goes(r) && !THEMSELVES.includes(r.table)).map((r) => `public.${r.table}`));
  const hanging = new Set<string>();
  for (let more = true; more; ) {
    more = false;
    for (const [name, columns] of tables) {
      if (going.has(name) || listed.has(name.replace(/^public\./, ""))) continue;
      if (![...columns.values()].some((c) => c.refs.some((ref) => going.has(ref.table)))) continue;
      going.add(name);
      hanging.add(name.replace(/^public\./, ""));
      more = true;
    }
  }
  return [...hanging].filter((t) => !read.has(t) && !(t in leftOut)).sort();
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
