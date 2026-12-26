// Whether a database change that arrives late may go live with its old number.
// A group (scripts/promote-migration-lib.mjs, "Groups") may carry a migration
// numbered below one already live. Production then receives it after that one,
// while a fresh database, which replays the files by number, receives it
// before. Where the two touch the same thing the results differ: a late
// rewrite of a function would win in production and lose on a fresh database.
// So both orders are built and every object in them compared. The test is
// supabase/production-order.integration.test.ts, in the required check
// "RLS integration". It cannot see pg_cron's timed jobs, which the test's
// Postgres does not have: checkGroup refuses a late change to one of those.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import type pg from "pg";

/** The migrations of this change that are numbered below the newest one on main, in order. */
export function lateMigrations(all: string[], onMain: string[]): string[] {
  const main = new Set(onMain);
  const newest = [...onMain].sort().at(-1) ?? "";
  return all.filter((name) => !main.has(name) && name < newest).sort();
}

/** The order production receives them in: what main holds first, then this change's own, each by number. */
export function productionOrder(all: string[], onMain: string[]): string[] {
  const main = new Set(onMain);
  return [...all.filter((name) => main.has(name)).sort(), ...all.filter((name) => !main.has(name)).sort()];
}

/**
 * The migrations main holds: from the file CI writes (MAIN_MIGRATIONS_FILE,
 * .github/workflows/ci.yml), or from this clone's origin/main on a person's
 * own machine. CI without the file fails, so the comparison cannot be skipped
 * by accident.
 */
export function migrationsOnMain(env: Record<string, string | undefined> = process.env): string[] {
  let listed: string;
  if (env.MAIN_MIGRATIONS_FILE) listed = readFileSync(env.MAIN_MIGRATIONS_FILE, "utf8");
  else if (env.CI) throw new Error("MAIN_MIGRATIONS_FILE is not set, so CI cannot tell which migrations are late.");
  else listed = execFileSync("git", ["ls-tree", "--name-only", "origin/main", "supabase/migrations/"], { encoding: "utf8" });
  const names = listed
    .split("\n")
    .map((line) => line.trim().split("/").at(-1) ?? "")
    .filter((name) => /^\d{14}_.+\.sql$/.test(name));
  if (names.length === 0) throw new Error("No migration was found on main; the list is wrong, not empty.");
  return names;
}

/** A list of grants in a fixed order: who was granted first is not a difference. */
const GRANTS = (acl: string) => `(select string_agg(a::text, ' ' order by a::text) from unnest(${acl}) a)`;
/**
 * The grants a table or counter really has. A new one with no grants of its own
 * holds an empty list, and one whose grants were taken away has its owner's
 * rights written out: the same rights, so not a difference (20261227090000).
 */
const RELATION_ACL = `coalesce(c.relacl, acldefault(case when c.relkind = 'S' then 's'::"char" else 'r'::"char" end, c.relowner))`;
/** Schemas that belong to Postgres itself. */
const OURS = (schema: string) => `${schema} not in ('pg_catalog', 'information_schema') and ${schema} !~ '^pg_(toast|temp)'`;

/**
 * Every object of a database: what it is, its name and everything that defines
 * it, as a list. Taken from Postgres's own catalogues, not
 * pg_dump, whose version must match the server's.
 */
const OBJECTS = `
select 'schema' as kind, n.nspname::text as name,
       jsonb_build_array(pg_get_userbyid(n.nspowner), ${GRANTS("n.nspacl")}, obj_description(n.oid, 'pg_namespace')) as definition
  from pg_namespace n where ${OURS("n.nspname")}
union all
select 'relation', c.oid::regclass::text,
       jsonb_build_array(c.relkind, c.relpersistence, c.relrowsecurity, c.relforcerowsecurity, c.relreplident, c.reloptions::text, pg_get_userbyid(c.relowner),
                 ${GRANTS(RELATION_ACL)}, obj_description(c.oid, 'pg_class'), pg_get_partkeydef(c.oid), pg_get_expr(c.relpartbound, c.oid),
                 case when c.relkind in ('v', 'm') then pg_get_viewdef(c.oid) end,
                 (select string_agg(i.inhparent::regclass::text, ' ' order by i.inhseqno) from pg_inherits i where i.inhrelid = c.oid))
  from pg_class c join pg_namespace n on n.oid = c.relnamespace where ${OURS("n.nspname")} and c.relkind in ('r', 'p', 'v', 'm', 'S', 'f', 'c')
union all
select 'column', a.attrelid::regclass::text || '.' || a.attname,
       jsonb_build_array(row_number() over (partition by a.attrelid order by a.attnum), format_type(a.atttypid, a.atttypmod), a.attnotnull,
                 pg_get_expr(d.adbin, d.adrelid), a.attidentity, a.attgenerated,
                 a.attcollation::regcollation::text, ${GRANTS("a.attacl")}, col_description(a.attrelid, a.attnum))
  from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
 where ${OURS("n.nspname")} and a.attnum > 0 and not a.attisdropped and c.relkind in ('r', 'p', 'v', 'm', 'f', 'c')
union all
select 'constraint', concat_ws(' on ', con.conname, nullif(con.conrelid, 0)::regclass::text, nullif(con.contypid, 0)::regtype::text),
       jsonb_build_array(pg_get_constraintdef(con.oid), con.convalidated, obj_description(con.oid, 'pg_constraint'))
  from pg_constraint con join pg_namespace n on n.oid = con.connamespace where ${OURS("n.nspname")}
union all
select 'index', i.indexrelid::regclass::text, jsonb_build_array(pg_get_indexdef(i.indexrelid), i.indisvalid, i.indisreplident, i.indisclustered)
  from pg_index i join pg_class c on c.oid = i.indexrelid join pg_namespace n on n.oid = c.relnamespace where ${OURS("n.nspname")}
union all
select 'trigger', t.tgname || ' on ' || t.tgrelid::regclass::text, jsonb_build_array(pg_get_triggerdef(t.oid), t.tgenabled, obj_description(t.oid, 'pg_trigger'))
  from pg_trigger t where not t.tgisinternal
union all
select 'policy', p.polname || ' on ' || p.polrelid::regclass::text,
       jsonb_build_array(p.polcmd, p.polpermissive, (select string_agg(case r when 0 then 'public' else pg_get_userbyid(r)::text end, ' ' order by r) from unnest(p.polroles) r),
                 pg_get_expr(p.polqual, p.polrelid), pg_get_expr(p.polwithcheck, p.polrelid), obj_description(p.oid, 'pg_policy'))
  from pg_policy p
union all
select 'function', f.oid::regprocedure::text,
       jsonb_build_array(case when f.prokind = 'a' then 'aggregate' else pg_get_functiondef(f.oid) end, pg_get_userbyid(f.proowner), ${GRANTS("f.proacl")}, obj_description(f.oid, 'pg_proc'))
  from pg_proc f join pg_namespace n on n.oid = f.pronamespace where ${OURS("n.nspname")}
union all
select 'type', t.oid::regtype::text,
       jsonb_build_array(t.typtype, (select string_agg(e.enumlabel, ', ' order by e.enumsortorder) from pg_enum e where e.enumtypid = t.oid),
                 case when t.typtype = 'd' then format_type(t.typbasetype, t.typtypmod) || ' ' || t.typnotnull || ' ' || coalesce(t.typdefault, '') end,
                 ${GRANTS("t.typacl")}, obj_description(t.oid, 'pg_type'))
  from pg_type t join pg_namespace n on n.oid = t.typnamespace where ${OURS("n.nspname")} and t.typtype in ('e', 'd', 'c', 'r')
union all
select 'sequence', s.seqrelid::regclass::text, jsonb_build_array(format_type(s.seqtypid, null), s.seqstart, s.seqincrement, s.seqmin, s.seqmax, s.seqcache, s.seqcycle) from pg_sequence s
union all
select 'extension', x.extname::text, jsonb_build_array(x.extnamespace::regnamespace::text, x.extversion) from pg_extension x
union all
select 'publication', p.pubname::text,
       jsonb_build_array(p.puballtables, p.pubinsert, p.pubupdate, p.pubdelete, p.pubtruncate, (select string_agg(r.prrelid::regclass::text, ' ' order by r.prrelid::regclass::text) from pg_publication_rel r where r.prpubid = p.oid))
  from pg_publication p
union all
select 'default grants', concat_ws(' ', pg_get_userbyid(a.defaclrole), nullif(a.defaclnamespace, 0)::regnamespace::text, a.defaclobjtype), jsonb_build_array(${GRANTS("a.defaclacl")}) from pg_default_acl a
union all
select 'event trigger', e.evtname::text, jsonb_build_array(e.evtevent, e.evtfoid::regprocedure::text, e.evtenabled, e.evttags::text) from pg_event_trigger e
union all
select 'rule', r.rulename || ' on ' || r.ev_class::regclass::text, jsonb_build_array(pg_get_ruledef(r.oid)) from pg_rewrite r join pg_class c on c.oid = r.ev_class join pg_namespace n on n.oid = c.relnamespace where ${OURS("n.nspname")} and r.rulename <> '_RETURN'
`;

const quoted = (name: string) => `"${name.replaceAll('"', '""')}"`;

/**
 * Everything in the database as text, by "kind name": every object, and the
 * rows the migrations themselves put in. Columns whose value is new in every
 * database (a made-up id, the moment of insertion) are left out of the rows.
 */
export async function describeDatabase(db: pg.Client): Promise<Map<string, string>> {
  // With no schema on the search path every name is written out in full.
  await db.query("select set_config('search_path', '', false)");
  const objects = await db.query<{ kind: string; name: string; definition: string }>(`select kind, name, definition::text from (${OBJECTS}) objects`);
  const all = new Map(objects.rows.map((row) => [`${row.kind} ${row.name}`, row.definition]));

  const tables = await db.query<{ schema: string; name: string; left_out: string[] }>(`
    select n.nspname as schema, c.relname as name,
           coalesce(array_agg(a.attname::text) filter (where pg_get_expr(d.adbin, d.adrelid) ~* '(random_uuid|uuid_generate|now\\(\\)|_timestamp|current_date|nextval)' or a.attidentity <> ''), '{}') as left_out
      from pg_class c join pg_namespace n on n.oid = c.relnamespace join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
      left join pg_attrdef d on d.adrelid = c.oid and d.adnum = a.attnum
     where ${OURS("n.nspname")} and c.relkind in ('r', 'p') group by 1, 2 order by 1, 2`);
  for (const table of tables.rows) {
    const { rows } = await db.query<{ row: string }>(
      `select (to_jsonb(t) - $1::text[])::text as row from ${quoted(table.schema)}.${quoted(table.name)} t order by 1`,
      [table.left_out],
    );
    if (rows.length > 0) all.set(`rows of ${table.schema}.${table.name}`, rows.map((row) => row.row).join("\n"));
  }
  return all;
}

/** The names of everything that is not the same in the two databases. */
export function differences(production: Map<string, string>, fresh: Map<string, string>): string[] {
  return [...new Set([...production.keys(), ...fresh.keys()])].filter((name) => production.get(name) !== fresh.get(name)).sort();
}
