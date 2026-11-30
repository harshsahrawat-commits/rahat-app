/**
 * The registry of every link a person can have: the table "Every link a
 * person can have" in docs/leaving.md, one row for each column that names a
 * member of staff, a child, a family or a sign-in, saying what happens to it
 * on that person's last day. The document is the registry, so the owner, a
 * builder and the reviewer read the same list the check reads.
 *
 * linksMissingFromRegistry() is check 9 of the leaving plan
 * (docs/leaving-plan.md, section 8): a new table that names a person, read
 * from supabase/migrations by schema-people.ts, fails `npm test` until its
 * row is written. registryProblems() keeps the list true the other way: a row
 * for a table or column that no longer exists or names nobody, a Who the
 * schema contradicts, a rule outside the seven, or an open link that does not
 * say which step settles it.
 *
 * Pure: the caller reads the files.
 */

import { personColumns, type PersonLink, type Tables, type Who } from "./schema-people";

/** What happens to a link on the person's last day. The words for each are in docs/leaving.md. */
export const RULES = ["kept", "ends", "moves", "stops", "erased", "closes", "open"] as const;
export type Rule = (typeof RULES)[number];

/** Who the registry may say a row names: the schema's five, and the Rahat team's own accounts. */
export const WHO = ["staff", "child", "family", "account", "several", "team"] as const;

export type RegistryRow = { table: string; column: string; who: string; rule: string; what: string; where: string };

const HEADING = "## Every link a person can have";
const HEADER = ["Table", "Column", "Who", "On a last day", "What happens", "Where"];

function cells(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((c) => c.trim().replace(/^`(.*)`$/, "$1"));
}

/** The rows of the registry's table, read from the document. Throws when the heading or the table is not there. */
export function readRegistry(markdown: string): RegistryRow[] {
  const lines = markdown.split(/\r?\n/);
  const start = lines.indexOf(HEADING);
  if (start === -1) throw new Error(`docs/leaving.md has no '${HEADING}' heading`);
  const header = lines.findIndex((l, i) => i > start && l.startsWith("|"));
  if (header === -1 || cells(lines[header]!).join("|") !== HEADER.join("|")) {
    throw new Error(`the registry's table must start with the columns ${HEADER.join(", ")}`);
  }
  const rows: RegistryRow[] = [];
  for (const line of lines.slice(header + 2)) {
    if (!line.startsWith("|")) break;
    const [table = "", column = "", who = "", rule = "", what = "", where = ""] = cells(line);
    rows.push({ table, column, who, rule, what, where });
  }
  return rows;
}

/** The columns that name a person and have no row: each fails check 9 until the registry says what happens to it. */
export function linksMissingFromRegistry(tables: Tables, registry: readonly RegistryRow[]): PersonLink[] {
  const listed = new Set(registry.map((r) => `${r.table}.${r.column}`));
  return personColumns(tables).filter((l) => !listed.has(`${l.table}.${l.column}`));
}

/**
 * Whether a row's Who agrees with the schema's. A sign-in may be written as
 * whoever holds it (a member of staff, a family, the Rahat team); a key to
 * staff, a child, a family, or a kind-tagged id, only as itself.
 */
function fits(schema: Who, row: string): boolean {
  return schema === "account" ? ["staff", "family", "account", "team"].includes(row) : row === schema;
}

const a = (who: Who): string => (who === "account" ? "an account" : who === "several" ? "several kinds of record" : who === "staff" ? "staff" : `a ${who}`);

/** What is wrong with the registry's rows, in their order; an empty list means every row is sound. */
export function registryProblems(registry: readonly RegistryRow[], tables: Tables): string[] {
  const named = new Map(personColumns(tables).map((l) => [`${l.table}.${l.column}`, l.who]));
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const row of registry) {
    const key = `${row.table}.${row.column}`;
    if (seen.has(key)) {
      problems.push(`${key}: listed twice`);
      continue;
    }
    seen.add(key);
    if (!(RULES as readonly string[]).includes(row.rule)) problems.push(`${key}: '${row.rule}' is not a rule (${RULES.join(", ")})`);
    if (!(WHO as readonly string[]).includes(row.who)) problems.push(`${key}: '${row.who}' is not who a link names (${WHO.join(", ")})`);
    if (!row.what) problems.push(`${key}: say what happens`);
    if (row.rule === "open" && !/\bL\d{1,2}\b|#\d+/.test(row.where)) {
      problems.push(`${key}: an open link names the plan step or issue that settles it under Where`);
    }
    const columns = tables.get(`public.${row.table}`);
    if (!columns) problems.push(`${key}: no such table in supabase/migrations`);
    else if (!columns.has(row.column)) problems.push(`${key}: no such column in supabase/migrations`);
    else if (!named.has(key)) {
      problems.push(
        `${key}: the schema does not see a person here; a column that holds a person's id with no key to say so is named in lib/leaving/schema-people.ts first`,
      );
    } else if (!fits(named.get(key)!, row.who)) problems.push(`${key}: the schema says this names ${a(named.get(key)!)}, not ${row.who}`);
  }
  return problems;
}
