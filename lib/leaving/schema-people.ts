/**
 * Reads Rahat's migrations into the tables that are live today, with their
 * columns, and finds the columns that name a person: a member of staff, a
 * child, a family, or a sign-in (an account, which can be any of them or the
 * Rahat team). The registry of every link a person can have
 * (docs/leaving.md) is checked against it, so a new table that names a
 * person cannot merge until it says what happens on that person's last day
 * (check 9 of docs/leaving-plan.md).
 *
 * The SQL is read as text, the way supabase/migrations.test.ts reads it, with
 * no database: comments, quoted strings and dollar-quoted function bodies are
 * blanked first, then each statement is followed in file order (create, drop,
 * and alter table's add, drop and rename column and add foreign key). A
 * column names a person when a foreign key points it at the id of
 * public.staff, public.students, public.guardians or auth.users, or, with no
 * key, when it is a uuid whose name says so (`approved_by`, `teacher_id`).
 * A table that points only at another table's row (a department member's
 * job, a meeting's invitation) is not a link of its own: what happens to that
 * row on a last day carries it.
 *
 * Pure apart from migrationsSql(), which reads the files.
 */

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Who a column names. An account is a sign-in: a member of staff, a parent or
 * the Rahat team. Several is an id whose record's kind says what it is (an
 * event about a child or about a member of staff).
 */
export type Who = "staff" | "child" | "family" | "account" | "several";

export type Column = { name: string; type: string; refs: { table: string; column: string }[] };
/** Live tables by schema-qualified name (`public.lessons`), each with its columns in the order they were made. */
export type Tables = Map<string, Map<string, Column>>;
export type PersonLink = { table: string; column: string; who: Who };

const PERSON_TABLES: Record<string, Who> = {
  "public.staff": "staff",
  "public.students": "child",
  "public.guardians": "family",
  "auth.users": "account",
};

/** A uuid column with no foreign key names a person when its name says who (the stamps `*_by` above all). */
const PERSON_NAME: readonly [RegExp, Exclude<Who, "several">][] = [
  [/(^|_)(staff|teacher|organiser|organizer)(_ids?)?$/, "staff"],
  [/(^|_)(student|child|children)(_ids?)?$/, "child"],
  [/(^|_)(guardian|parent|family)(_ids?)?$/, "family"],
  [/(^|_)(user|person|people|member|owner|author|writer|signer|recipient|sender|approver|actor|asker)(_ids?)?$|_by$|^by_/, "account"],
];

/**
 * Ids with no key, whose row says what kind of record they are, and which can
 * name a person. `<x>_id` beside `<x>_kind` or `<x>_type` is found by its
 * name (an event's `entity_id`, a visit's `subject_id`); these are the ones
 * whose names do not show it, named by hand when they are built.
 */
const SEVERAL_BY_HAND: ReadonlySet<string> = new Set([
  "public.import_records.rahat_id", // the Rahat row an imported child or member of staff became; `kind` says which
  "public.meeting_invites.targets", // one child or one colleague, when `audience` is 'child' or 'colleague'
]);

/** Every migration in supabase/migrations, in the order they run, as one text. */
export function migrationsSql(dir: string): string {
  return readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((f) => readFileSync(join(dir, f), "utf8"))
    .join("\n;\n");
}

/**
 * The SQL with every comment, quoted string and dollar-quoted body blanked,
 * in one pass, so that a `;` or `create table` inside one never counts.
 */
export function blankSql(sql: string): string {
  let out = "";
  let i = 0;
  while (i < sql.length) {
    const ch = sql[i]!;
    const next = sql[i + 1];
    if (ch === "-" && next === "-") {
      const end = sql.indexOf("\n", i);
      i = end === -1 ? sql.length : end;
      out += " ";
    } else if (ch === "/" && next === "*") {
      // Postgres block comments nest.
      let depth = 1;
      i += 2;
      while (i < sql.length && depth > 0) {
        if (sql.startsWith("/*", i)) {
          depth++;
          i += 2;
        } else if (sql.startsWith("*/", i)) {
          depth--;
          i += 2;
        } else i++;
      }
      out += " ";
    } else if (ch === "'") {
      // E'...' strings take backslash escapes; every string doubles a quote inside it.
      const escapes = /(^|[^a-z0-9_])e$/i.test(out);
      i++;
      while (i < sql.length) {
        if (escapes && sql[i] === "\\") i += 2;
        else if (sql[i] === "'" && sql[i + 1] === "'") i += 2;
        else if (sql[i] === "'") {
          i++;
          break;
        } else i++;
      }
      out += "''";
    } else if (ch === '"') {
      const end = sql.indexOf('"', i + 1);
      const ident = sql.slice(i, end === -1 ? sql.length : end + 1);
      out += ident;
      i += ident.length;
    } else if (ch === "$" && !/[a-z0-9_$]$/i.test(out)) {
      const tag = /^\$(?:[a-z_][a-z0-9_]*)?\$/i.exec(sql.slice(i, i + 64))?.[0];
      if (tag) {
        const end = sql.indexOf(tag, i + tag.length);
        i = end === -1 ? sql.length : end + tag.length;
        out += " $$ ";
      } else {
        out += ch;
        i++;
      }
    } else {
      out += ch;
      i++;
    }
  }
  return out;
}

// A table's name as SQL may write it: `staff`, `public.staff`, `"public"."staff"`.
const NAME = String.raw`((?:"[^"]+"|\w+)(?:\.(?:"[^"]+"|\w+))?)`;
const COLUMN = String.raw`("[^"]+"|\w+)`;
const CREATE_TABLE = new RegExp(String.raw`^create (?:unlogged )?table (?:if not exists )?${NAME} ?\(([\s\S]*)\)[^)]*$`, "i");
const ALTER_TABLE = new RegExp(String.raw`^alter table (?:if exists )?(?:only )?${NAME} (.*)$`, "i");
const REFERENCES = new RegExp(String.raw`references ?${NAME} ?(?:\(([^)]*)\))?`, "i");
const FOREIGN_KEY = new RegExp(String.raw`foreign key ?\(([^)]*)\) ?references ?${NAME} ?(?:\(([^)]*)\))?`, "i");
const DROP_COLUMN = new RegExp(String.raw`^drop (?:column )?(?:if exists )?${COLUMN}`, "i");
const RENAME_COLUMN = new RegExp(String.raw`^rename (?:column )?${COLUMN} to ${COLUMN}$`, "i");
const RENAME_TABLE = new RegExp(String.raw`^rename to ${COLUMN}$`, "i");

function tableName(raw: string): string {
  const name = raw.replace(/"/g, "").toLowerCase();
  return name.includes(".") ? name : `public.${name}`;
}

function ident(raw: string): string {
  return raw.trim().replace(/"/g, "").toLowerCase();
}

/** Split a list at its top-level commas, leaving commas inside brackets alone. */
function splitTopLevel(list: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = "";
  for (const ch of list) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) {
      parts.push(current.trim());
      current = "";
    } else current += ch;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

const NOT_A_COLUMN = new Set(["constraint", "primary", "unique", "foreign", "check", "exclude", "like"]);

function columnFrom(definition: string): Column | null {
  const m = /^("?[a-z_][a-z0-9_]*"?)\s+(\S[\s\S]*)$/i.exec(definition.trim());
  if (!m || NOT_A_COLUMN.has(ident(m[1]!))) return null;
  const rest = m[2]!;
  const ref = REFERENCES.exec(rest);
  return {
    name: ident(m[1]!),
    type: rest.split(/\s+/)[0]!.toLowerCase(),
    refs: ref ? [{ table: tableName(ref[1]!), column: ref[2] ? ident(ref[2]) : "id" }] : [],
  };
}

/** A table-level `foreign key (a, b) references t (x, y)`: each column paired with the one it points at. */
function foreignKey(columns: Map<string, Column>, clause: string): void {
  const m = FOREIGN_KEY.exec(clause);
  if (!m) return;
  const from = m[1]!.split(",").map(ident);
  const to = m[3] ? m[3].split(",").map(ident) : from.length === 1 ? ["id"] : [];
  from.forEach((name, i) => {
    const column = columns.get(name);
    if (column && to[i]) column.refs.push({ table: tableName(m[2]!), column: to[i]! });
  });
}

/** Every table that is live after all the migrations, with its columns. Tables outside public are left out. */
export function liveTables(sql: string): Tables {
  const tables: Tables = new Map();
  for (const raw of blankSql(sql).split(";")) {
    const statement = raw.trim().replace(/\s+/g, " ");
    let m: RegExpExecArray | null;
    if ((m = CREATE_TABLE.exec(statement))) {
      const name = tableName(m[1]!);
      if (!name.startsWith("public.")) continue;
      if (/^create table if not exists/i.test(statement) && tables.has(name)) continue;
      const columns = new Map<string, Column>();
      const parts = splitTopLevel(m[2]!);
      for (const part of parts) {
        const column = columnFrom(part);
        if (column) columns.set(column.name, column);
      }
      for (const part of parts) if (/foreign key/i.test(part)) foreignKey(columns, part);
      tables.set(name, columns);
    } else if ((m = /^drop table (?:if exists )?(.*)$/i.exec(statement))) {
      for (const name of m[1]!.replace(/\b(cascade|restrict)\b/gi, "").split(",")) tables.delete(tableName(name.trim()));
    } else if ((m = ALTER_TABLE.exec(statement))) {
      const name = tableName(m[1]!);
      const columns = tables.get(name);
      if (!columns) continue;
      for (const action of splitTopLevel(m[2]!)) {
        let a: RegExpExecArray | null;
        if ((a = /^add (?:constraint \S+ )?foreign key/i.exec(action))) foreignKey(columns, action);
        else if ((a = /^add (?:column )?(?:if not exists )?(.*)$/i.exec(action)) && !/^add (constraint|primary|unique|check|exclude)\b/i.test(action)) {
          const column = columnFrom(a[1]!);
          if (column) columns.set(column.name, column);
        } else if ((a = RENAME_TABLE.exec(action))) {
          // A renamed table keeps its schema.
          tables.delete(name);
          tables.set(`${name.slice(0, name.indexOf(".") + 1)}${ident(a[1]!)}`, columns);
        } else if (/^(drop|rename) constraint\b/i.test(action)) continue;
        else if ((a = DROP_COLUMN.exec(action))) columns.delete(ident(a[1]!));
        else if ((a = RENAME_COLUMN.exec(action))) {
          const column = columns.get(ident(a[1]!));
          if (!column) continue;
          columns.delete(column.name);
          column.name = ident(a[2]!);
          columns.set(column.name, column);
        }
      }
    }
  }
  return tables;
}

/**
 * Who a column names, or null when it names nobody. Given its table, a column
 * whose row says what kind of record its id is (SEVERAL_BY_HAND, or `<x>_id`
 * beside `<x>_kind` or `<x>_type`) names several.
 */
export function whoIn(column: Column, table?: { name: string; columns: Map<string, Column> }): Who | null {
  for (const ref of column.refs) {
    const who = PERSON_TABLES[ref.table];
    if (who && ref.column === "id") return who;
  }
  if (column.refs.length > 0 || !/^uuid/.test(column.type)) return null;
  const byName = PERSON_NAME.find(([re]) => re.test(column.name))?.[1];
  if (byName) return byName;
  if (!table) return null;
  if (SEVERAL_BY_HAND.has(`${table.name}.${column.name}`)) return "several";
  const stem = /^(.+)_id$/.exec(column.name)?.[1];
  if (stem && (table.columns.has(`${stem}_kind`) || table.columns.has(`${stem}_type`))) return "several";
  return null;
}

/** Every column of every live table that names a person, tables in name order, columns in the order they were made. */
export function personColumns(tables: Tables): PersonLink[] {
  const links: PersonLink[] = [];
  for (const [table, columns] of [...tables].sort(([a], [b]) => a.localeCompare(b))) {
    for (const column of columns.values()) {
      const who = whoIn(column, { name: table, columns });
      if (who) links.push({ table: table.replace(/^public\./, ""), column: column.name, who });
    }
  }
  return links;
}
