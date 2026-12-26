/**
 * Applying a school's week-two plan to its database, and putting it back
 * (docs/adapting-plan.md, section 5.5; pull request A12, part 2). The plain
 * rules of what goes in are ./apply.ts; this writes them, over a direct
 * connection as the migrations' role, the way the loader writes a school
 * (scripts/school-import/db.mjs), so nobody is signed in and the tables' own
 * rules and guards still check every row. It runs only as the Rahat team's
 * command on a database on this machine (`npm run plan:apply`, ./apply.live.test.ts);
 * A13 brings it to the live system as the team's action.
 *
 * ONE BATCH, BEFORE AND AFTER KEPT. Everything is written in one
 * transaction: the application (case_applications), then each record added
 * or changed, each noted in case_applied_changes in the order it was
 * written with the row as it was before (none when the batch added it) and
 * after. Then code counts the school (countAfter()) and keeps the count on
 * the application. If any row is refused, nothing is written.
 *
 * PUT BACK AS ONE STEP. The changes go back in the opposite order. A row
 * that still reads exactly as the batch left it is put back: a line the
 * batch added to the rulebook is taken out (nothing in the rulebook is
 * deleted), a member it added to Finance comes out, and Finance is switched
 * off again if the batch switched it on. A row is left as it is, and marked
 * so with why for the Rahat team, when it changed since, or when what the
 * school did since depends on it: a member who holds one of Finance's jobs,
 * the last member of a Finance that stays on, a Finance another department
 * now sends its work to. A line applied again while an earlier time's line
 * of the same words still stands is not added twice.
 *
 * WHAT THIS WRITES: the people, Classes and Sections of the school's staff
 * list and student list, through the loader's import code
 * (./apply-lists-db.ts); its year planner's days, in the school calendar
 * (./apply-calendar-db.ts); its timetable, with who teaches what
 * (./apply-timetable-db.ts); the settings the plan names in words, by the
 * exact change Claude Code wrote for each (./apply-settings.ts); the school's
 * rulebook, and each line of it that is a procedure with steps as a school
 * skill too, read by whoever the line is for; and Finance switched on with the people the owner named in it
 * (decision 19), each matched by name to exactly one member of the school's
 * staff. A put back leaves the staff and children in Rahat, marked as loaded
 * by the plan (the owner, 28 November 2026). The other readings are named as
 * still to set up by hand.
 *
 * NO MODEL. Plain code decides every row.
 */

import type { PlanCase } from "@/app/team/[school]/plan/plan-view";
import { batchForCase, countAfter, stillByHand, type Application, type Batch, type CountInput, type Counted, type ListTallies, type PlanVersion } from "./apply";
import { loadCalendars, putBackCalendar } from "./apply-calendar-db";
import { sameSkillName } from "@/lib/agent/skills";
import { LIST_WORDS } from "./apply-lists";
import { loadLists, type FetchFile } from "./apply-lists-db";
import { SETTINGS_WORDS, settingsToApply } from "./apply-settings";
import { loadTimetable, NEEDS_TABLE, putBackWeek, WEEK_TABLE, WEEK_WORDS } from "./apply-timetable-db";
import { whoForOf } from "./who-for";

/** The one thing this needs of a database connection: pg's Client has it. */
export type Sql = { query: (text: string, values?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }> };

/** Where the change line of a list the plan loaded points: the loader's own record of what came in, by the list's source. */
const LISTS_TABLE = "import_records";
/** The school tables a batch writes row by row, and so the only ones a put back touches; never the ledger, a document or a file. */
export const APPLIED_TABLES = ["calendar_weeks", "calendar_days", "school_rulebook", "rahat_skills", "school_settings", "department_members", "departments"] as const;
export type AppliedTable = (typeof APPLIED_TABLES)[number];

/** A summary line is at most this long (case_applied_changes_summary_check). */
const SUMMARY_CHARS = 500;

export const APPLY_DB_WORDS = {
  noSchool: (slug: string) => `There is no school at /${slug}.`,
  noCase: "This school has no case file.",
  noFinance: "This school has no Finance department.",
  financeName: (name: string) => `Nobody on the school's staff today is called ${name}, so they cannot be put in Finance. Correct the name in a new version of the plan.`,
  financeTwice: (name: string) => `Two people on the school's staff are called ${name}. Rahat will not guess which one goes in Finance: say it in a new version of the plan.`,
  financeDated: (name: string) =>
    `${name} already has a place in Finance that starts later or ends on a set day, so Rahat will not add a second one. Change that place in School set-up, or name someone else in a new version of the plan.`,
  financeEmpty: (from: string) =>
    `Finance would have nobody in it from ${from}, for example because someone named for it leaves then. Name someone who stays in a new version of the plan.`,
  changedSince: "it changed since",
  holdsJob: "the person holds one of the department's jobs since",
  takesWork: (names: string) => `${names} now sends its work there`,
  wouldBeEmpty: "the department would have nobody in it",
  skillClash: (name: string) =>
    `The school already has a skill called "${name}", in use or waiting for the admin. Give the procedure another name in a new version of the plan, or stop that skill first.`,
  skillStays: (name: string) => `The school's skill "${name}" stays as the school has it.`,
  skillStopped: (name: string) => `The school stopped the skill "${name}" after an earlier applying, so it is not added again.`,
  skillInUse: "the school changed the skill made from it since and still uses it",
  nothingApplied: "No plan of this school stands applied, so there is nothing to put back.",
} as const;

export type ApplyResult =
  /** `notes` is what the Rahat team should know beside the changes: who was already there, who waits, what is still to do by hand. */
  | { ok: true; applicationId: string; batch: Batch; changes: string[]; notes: string[]; counted: Counted }
  | { ok: false; why: string };

/** A change put back leaves the school as it was; one left as it is says why, in plain words. */
export type PutBackResult =
  | { ok: true; applicationId: string; putBack: string[]; leftAsItIs: { summary: string; why: string }[] }
  | { ok: false; why: string };

const cut = (s: string) => (s.length <= SUMMARY_CHARS ? s : `${s.slice(0, SUMMARY_CHARS - 1)}…`);

/** The rows of one case table, as the team's case_rows() hands them to the plan's page: the same columns and order. */
async function caseTable(db: Sql, table: string, caseId: string): Promise<unknown[]> {
  const got = await db.query(
    `select coalesce(jsonb_agg(r.item order by (r.item ->> 'added_at')::timestamptz nulls last, r.item::text collate "C"), '[]'::jsonb) as rows
       from (select to_jsonb(t.*) as item from public.${table} t where t.case_id = $1) r`,
    [caseId],
  );
  return (got.rows[0]?.rows as unknown[]) ?? [];
}

export type CaseOnFile = { schoolId: string; caseId: string; c: PlanCase; plans: PlanVersion[]; applications: Application[] };

/** The school's case, read as the plan's page reads it, with the case row locked so two runs never apply at once. */
export async function readSchoolCase(db: Sql, slug: string): Promise<CaseOnFile | { why: string }> {
  const school = (await db.query("select id, name from public.schools where slug = $1", [slug])).rows[0];
  if (!school) return { why: APPLY_DB_WORDS.noSchool(slug) };
  const opened = (await db.query("select id from public.onboarding_cases where school_id = $1 for update", [school.id])).rows[0];
  if (!opened) return { why: APPLY_DB_WORDS.noCase };
  const caseId = opened.id as string;
  // One after another: a connection runs one query at a time.
  const tables = ["case_people", "case_sources", "case_findings", "case_contradictions", "case_contradiction_findings", "case_proposals", "case_plans", "case_applications"];
  const rows: unknown[][] = [];
  for (const t of tables) rows.push(await caseTable(db, t, caseId));
  const [people, sources, findings, contradictions, links, proposals, plans, applications] = rows;
  // Who a rule can be for, from the same list the team's page read, so the plan is made again with the same names.
  const whoFor = whoForOf((await db.query("select public.school_who_for($1) as w", [school.id])).rows[0]?.w);
  return {
    schoolId: school.id as string,
    caseId,
    c: {
      schoolName: school.name as string,
      people: people as PlanCase["people"],
      sources: sources as PlanCase["sources"],
      findings: findings as PlanCase["findings"],
      contradictions: contradictions as PlanCase["contradictions"],
      links: links as PlanCase["links"],
      proposals: proposals as PlanCase["proposals"],
      whoFor,
    },
    plans: plans as PlanVersion[],
    applications: applications as Application[],
  };
}

async function inTransaction<T>(db: Sql, fn: () => Promise<T>): Promise<T> {
  await db.query("begin");
  try {
    const out = await fn();
    await db.query("commit");
    return out;
  } catch (e) {
    await db.query("rollback");
    throw e;
  }
}

/** A refusal that undoes the whole transaction but is an answer, not a fault. */
class Refused extends Error {}

/** A school row as JSON, the way case_applied_changes keeps it and a put back compares it. */
/**
 * Whether a row reads as the applying left it. A column added after the record was saved (such as who a
 * rulebook line is for, 20261209180000) is missing from the saved copy: it counts as unchanged while it is
 * still empty, and as a change once it holds a value (review of #1352). Compared in the database, so a value
 * reads the same however it was written.
 */
export async function sameAsApplied(db: Sql, now: Record<string, unknown>, after: Record<string, unknown>): Promise<boolean> {
  const sql = `select (select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb)
                         from jsonb_each($1::jsonb) as e
                        where $2::jsonb ? e.key or e.value <> 'null'::jsonb) = $2::jsonb as same`;
  return (await db.query(sql, [JSON.stringify(now), JSON.stringify(after)])).rows[0]!.same as boolean;
}

type RulebookLine = Batch["rulebook"][number];

/** What makes a line of the plan its own line of the rulebook: where it belongs, its words, and who it is for. */
const lineKey = (l: Pick<RulebookLine, "place" | "words" | "forKind" | "forCode">) => JSON.stringify([l.place, l.words, l.forKind, l.forCode]);

/**
 * The rulebook line each of the plan's lines already stands as, from an
 * earlier applying, by lineKey(). One rule can be said for two kinds of
 * people, so a line first looks for the one of its words that is for the same
 * people; only then does it take one of its words nobody else in the plan is,
 * because the admin may have changed who that one is for.
 */
async function standingLines(db: Sql, schoolId: string, lines: readonly RulebookLine[]): Promise<Map<string, string>> {
  const rows = (
    await db.query("select id, place, applied_words, for_kind, for_code from public.school_rulebook where school_id = $1 and removed_at is null order by added_at", [schoolId])
  ).rows as { id: string; place: string; applied_words: string; for_kind: string | null; for_code: string | null }[];
  const found = new Map<string, string>();
  const taken = new Set<string>();
  const take = (line: RulebookLine, fits: (r: (typeof rows)[number]) => boolean) => {
    if (found.has(lineKey(line))) return;
    const row = rows.find((r) => !taken.has(r.id) && r.place === line.place && r.applied_words === line.words && fits(r));
    if (!row) return;
    taken.add(row.id);
    found.set(lineKey(line), row.id);
  };
  for (const line of lines) take(line, (r) => r.for_kind === line.forKind && r.for_code === line.forCode);
  for (const line of lines) take(line, () => true);
  return found;
}

async function rowOf(db: Sql, table: AppliedTable, id: string): Promise<Record<string, unknown> | null> {
  const got = await db.query(`select to_jsonb(t.*) as row from public.${table} t where t.id = $1`, [id]);
  return (got.rows[0]?.row as Record<string, unknown>) ?? null;
}

/**
 * Applies the version of the plan carrying the heads' go-ahead to the school
 * at `slug`, as one batch, and counts the school after. `today` is the day in
 * India, from which new Finance members belong and up to which children who
 * have joined go in. `fetchFile` fetches a file of the case, which a student
 * list's children are read from again. `settings` is the exact change written
 * for each line of the plan about a setting, as JSON (./apply-settings.ts), and
 * `bell` the times of the timetable's periods, null to leave the timetable by
 * hand (./apply-timetable.ts).
 */
export async function applyPlan(
  db: Sql,
  slug: string,
  today: string,
  { fetchFile, settings, bell }: { fetchFile?: FetchFile; settings?: unknown; bell?: unknown } = {},
): Promise<ApplyResult> {
  try {
    return await inTransaction(db, async () => {
      const read = await readSchoolCase(db, slug);
      if ("why" in read) throw new Refused(read.why);
      const answer = batchForCase(read.c, read.plans, read.applications, today);
      if (!answer.ok) throw new Refused(answer.why);
      const batch = answer.batch;
      const { schoolId, caseId } = read;
      const chosen = settingsToApply(batch.rulebook, settings, read.c.whoFor);
      if (!chosen.ok) throw new Refused(chosen.why);

      const applicationId = (
        await db.query("insert into public.case_applications (case_id, school_id, plan_id) values ($1, $2, $3) returning id", [caseId, schoolId, batch.planId])
      ).rows[0]!.id as string;
      const changes: string[] = [];
      const note = async (table: string, key: Record<string, string>, summary: string, before: unknown, after: unknown) => {
        changes.push(summary);
        await db.query(
          `insert into public.case_applied_changes (case_id, school_id, application_id, position, table_name, row_key, summary, before, after)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [caseId, schoolId, applicationId, changes.length, table, JSON.stringify(key), cut(summary), before === null ? null : JSON.stringify(before), JSON.stringify(after)],
        );
      };
      const record = (table: AppliedTable, id: string, summary: string, before: unknown, after: unknown) => note(table, { id }, summary, before, after);

      // The school's own lists first: the people the owner named for Finance may come in with the staff list. Each list is one
      // line here; the records it brought in are in import_records, under its own source.
      const lists = await loadLists(db, { id: schoolId, slug, name: read.c.schoolName }, batch.readings, today, fetchFile);
      if (!lists.ok) throw new Refused(lists.why);
      for (const list of lists.changes) await note(LISTS_TABLE, { source: list.source }, list.summary, null, { source: list.source, added: list.added });

      // Then the year planner's days, which may be for a Class the student list has just brought in.
      const calendar = await loadCalendars(db, schoolId, caseId, batch.readings);
      if (!calendar.ok) throw new Refused(calendar.why);
      for (const ch of calendar.changes) await record(ch.table, ch.row.id as string, ch.summary, null, ch.row);
      // Then the timetable, for the Sections and teachers the lists brought in.
      const timetable = await loadTimetable(db, schoolId, batch.readings, today, bell);
      if (!timetable.ok) throw new Refused(timetable.why);
      for (const ch of timetable.changes) await note(ch.table, { session: ch.session }, ch.summary, null, ch.after);
      const byHand = stillByHand(batch.readings, { timetable: bell === null });
      const notes = [...lists.notes, ...calendar.notes, ...timetable.notes, ...chosen.left.map(SETTINGS_WORDS.leftAsItIs), ...(byHand.length > 0 ? [LIST_WORDS.byHand(byHand)] : [])];

      // Finance's people, by name: a plan that names someone the school does not have is refused whole.
      const finance = (await db.query("select id, is_on from public.departments where school_id = $1 and built_in_key = 'finance'", [schoolId])).rows[0];
      if (!finance) throw new Refused(APPLY_DB_WORDS.noFinance);
      const staffIds: { id: string; name: string }[] = [];
      for (const name of batch.finance) {
        const found = (
          await db.query(
            `select id, full_name from public.staff
              where school_id = $1 and lower(btrim(full_name)) = lower(btrim($2))
                and (joined_on is null or joined_on <= $3::date) and (left_on is null or left_on >= $3::date)`,
            [schoolId, name, today],
          )
        ).rows;
        if (found.length === 0) throw new Refused(APPLY_DB_WORDS.financeName(name));
        if (found.length > 1) throw new Refused(APPLY_DB_WORDS.financeTwice(name));
        staffIds.push({ id: found[0]!.id as string, name: found[0]!.full_name as string });
      }

      // A line that is a procedure is a school skill too, tied to the line, so whoever the line is for can use it
      // (rahat_skills_read, 20261224110000). One the school changed or stopped after an earlier applying is its own
      // now. One in use whose line the admin took out since can be used by nobody, so it goes by the new line, with the
      // school's steps. Any other skill of that name stops the plan, because two of one name could not be told apart.
      const skillFrom = async (line: Batch["rulebook"][number], rulebookId: string) => {
        if (!line.procedure) return;
        const { name, steps } = line.procedure;
        const inUse = (
          await db.query(
            `select k.id, k.name, k.rulebook_id, r.removed_at is not null as line_out, to_jsonb(k.*) as row
               from public.rahat_skills k left join public.school_rulebook r on r.id = k.rulebook_id
              where k.school_id = $1 and k.scope = 'school' and k.status in ('active', 'waiting')`,
            [schoolId],
          )
        ).rows;
        const own = inUse.find((k) => k.rulebook_id === rulebookId);
        if (own) {
          notes.push(APPLY_DB_WORDS.skillStays(own.name as string));
          return;
        }
        const named = inUse.filter((k) => sameSkillName(k.name as string, name));
        const loose = named.length === 1 && named[0]!.line_out === true ? named[0]! : null;
        if (loose) {
          const row = (await db.query("update public.rahat_skills set rulebook_id = $2 where id = $1 returning to_jsonb(rahat_skills.*) as row", [loose.id, rulebookId])).rows[0]!.row;
          await record("rahat_skills", loose.id as string, `Tied the school skill to its rule again: ${loose.name}`, loose.row, row);
          notes.push(APPLY_DB_WORDS.skillStays(loose.name as string));
          return;
        }
        if (named.length > 0) throw new Refused(APPLY_DB_WORDS.skillClash(name));
        const stopped = await db.query(
          `select k.name from public.case_applied_changes c join public.rahat_skills k on k.id = (c.row_key ->> 'id')::uuid
            where c.case_id = $1 and c.table_name = 'rahat_skills' and c.put_back = 'changed_since' and k.status = 'stopped'`,
          [caseId],
        );
        if (stopped.rows.some((k) => sameSkillName(k.name as string, name))) {
          notes.push(APPLY_DB_WORDS.skillStopped(name));
          return;
        }
        const row = (
          await db.query(
            `insert into public.rahat_skills (school_id, scope, name, origin, status, decided_at, rulebook_id)
             values ($1, 'school', $2, 'onboarding', 'active', now(), $3) returning to_jsonb(rahat_skills.*) as row`,
            [schoolId, name, rulebookId],
          )
        ).rows[0]!.row as Record<string, unknown>;
        await db.query("insert into public.rahat_skill_versions (school_id, skill_id, n, steps) values ($1, $2, 1, $3)", [schoolId, row.id, steps.join("\n")]);
        await record("rahat_skills", row.id as string, `Added the school skill: ${name}`, null, row);
      };

      // The rulebook: one line a row, with where it belongs, who it is for and no word of who backs it. A line already
      // standing from an earlier time, as applied, stays as the school has it: the admin may have corrected it.
      const standing = await standingLines(db, schoolId, batch.rulebook);
      for (const line of batch.rulebook) {
        const stands = standing.get(lineKey(line));
        if (stands) {
          await skillFrom(line, stands);
          continue;
        }
        // Who the line is for comes with it: everyone, one kind of staff account, or a responsibility's holders (audit F-045).
        // added_at is the clock, not the transaction's one moment, so each line is later than the one before and
        // School rules shows a heading's lines in the plan's order (lib/rulebook/read.ts sorts by added_at).
        const row = (
          await db.query(
            "insert into public.school_rulebook (school_id, place, words, for_kind, for_code, added_at) values ($1, $2, $3, $4, $5, clock_timestamp()) returning to_jsonb(school_rulebook.*) as row",
            [schoolId, line.place, line.words, line.forKind, line.forCode],
          )
        ).rows[0]!.row as Record<string, unknown>;
        standing.set(lineKey(line), row.id as string);
        await record("school_rulebook", row.id as string, `Added to the rulebook: ${line.words}`, null, row);
        await skillFrom(line, row.id as string);
      }

      // The settings, each as exactly written for the plan's own line; one that holds the value already is left as it is,
      // and so is one the school moved away from that value after an earlier applying.
      for (const c of chosen.changes) {
        const standing = (
          await db.query("select id, to_jsonb(s.*) as row, value = $3::jsonb as same from public.school_settings s where school_id = $1 and key = $2", [schoolId, c.key, JSON.stringify(c.value)])
        ).rows[0];
        if (standing?.same === true) {
          notes.push(SETTINGS_WORDS.already(c.key, c.value));
          continue;
        }
        const before = (standing?.row as Record<string, unknown> | undefined) ?? null;
        const movedAway = await db.query(
          `select 1 from public.case_applied_changes
            where case_id = $1 and table_name = 'school_settings' and put_back = 'changed_since' and after ->> 'key' = $2 and after -> 'value' = $3::jsonb`,
          [caseId, c.key, JSON.stringify(c.value)],
        );
        if (movedAway.rows.length > 0) {
          notes.push(SETTINGS_WORDS.changed(c.key, before?.value));
          continue;
        }
        if (c.who !== undefined) notes.push(SETTINGS_WORDS.forSome(c.key, c.who));
        const row = (
          await db.query(
            "insert into public.school_settings (school_id, key, value) values ($1, $2, $3) on conflict (school_id, key) do update set value = excluded.value returning to_jsonb(school_settings.*) as row",
            [schoolId, c.key, JSON.stringify(c.value)],
          )
        ).rows[0]!.row as Record<string, unknown>;
        await record("school_settings", row.id as string, SETTINGS_WORDS.set(c.key, c.value, before?.value, c.line), before, row);
      }

      // Finance: each person named, unless already in it from today for good, then switched on (decision 19).
      // A place of theirs that starts later or ends on a set day is not that, and a second place on the same
      // days is refused by department_members_guard, so it is named plainly rather than skipped.
      for (const person of staffIds) {
        const inIt = await db.query(
          `select (valid_from <= $3::date and valid_to is null) as for_good from public.department_members
            where department_id = $1 and staff_id = $2 and (valid_to is null or valid_to >= $3::date)`,
          [finance.id, person.id, today],
        );
        if (inIt.rows.some((r) => r.for_good === true)) continue;
        if (inIt.rows.length > 0) throw new Refused(APPLY_DB_WORDS.financeDated(person.name));
        const row = (
          await db.query(
            "insert into public.department_members (school_id, department_id, staff_id, valid_from) values ($1, $2, $3, $4) returning to_jsonb(department_members.*) as row",
            [schoolId, finance.id, person.id, today],
          )
        ).rows[0]!.row as Record<string, unknown>;
        await record("department_members", row.id as string, `Put ${person.name} in Finance`, null, row);
      }
      if (!finance.is_on) {
        const before = await rowOf(db, "departments", finance.id as string);
        let after: Record<string, unknown>;
        try {
          after = (await db.query("update public.departments set is_on = true where id = $1 returning to_jsonb(departments.*) as row", [finance.id])).rows[0]!
            .row as Record<string, unknown>;
        } catch (e) {
          // Finance is never on with nobody in it (departments_guard).
          const err = e as { hint?: string; detail?: string };
          if (err.hint !== "department_needs_member") throw e;
          let from = today;
          try {
            from = String((JSON.parse(err.detail ?? "{}") as { from?: unknown }).from ?? today);
          } catch {
            // The day is a help to the reader, not needed to refuse.
          }
          throw new Refused(APPLY_DB_WORDS.financeEmpty(from));
        }
        await record("departments", finance.id as string, "Switched Finance on", before, after);
      }

      const counted = countAfter(await countSchool(db, schoolId, today, lists.inLists));
      await db.query("update public.case_applications set counted = $2 where id = $1", [applicationId, JSON.stringify(counted)]);
      return { ok: true as const, applicationId, batch, changes, notes, counted };
    });
  } catch (e) {
    if (e instanceof Refused) return { ok: false, why: e.message };
    throw e;
  }
}

/**
 * What the school's Rahat holds today, for countAfter(): the Sections of its
 * current session, the staff who have not left (the admin, whom school:create
 * makes and no staff list names, aside), the children with a place in a
 * Section of the current session, the Sections with no Class teacher today,
 * and whether Finance is on and who in it can sign in. `lists` is how many
 * the school's own lists hold (loadLists()).
 */
export async function countSchool(
  db: Sql,
  schoolId: string,
  today: string,
  lists: ListTallies,
): Promise<CountInput> {
  const n = (
    await db.query(
      `select
         (select count(*) from public.sections s join public.schools sc on sc.id = s.school_id and sc.current_session_id = s.session_id
           where s.school_id = $1)::int as sections,
         (select count(*) from public.staff st
           where st.school_id = $1 and st.role <> 'admin' and (st.left_on is null or st.left_on >= $2::date))::int as staff,
         (select count(distinct e.student_id) from public.enrollments e join public.schools sc on sc.id = e.school_id and sc.current_session_id = e.session_id
           where e.school_id = $1 and e.status <> 'entered_in_error' and e.valid_from <= $2::date and (e.valid_to is null or e.valid_to >= $2::date))::int as children`,
      [schoolId, today],
    )
  ).rows[0]!;
  const without = (
    await db.query(
      `select public.section_label(cl.name, cl.short_name, s.name) as label
         from public.sections s
         join public.schools sc on sc.id = s.school_id and sc.current_session_id = s.session_id
         join public.class_levels cl on cl.id = s.class_level_id
        where s.school_id = $1
          and not exists (
            select 1 from public.responsibility_assignments ra
             where ra.section_id = s.id and ra.code = 'class_teacher'
               and ra.valid_from <= $2::date and (ra.valid_to is null or ra.valid_to >= $2::date))
        order by cl.sort_order, s.name nulls first`,
      [schoolId, today],
    )
  ).rows.map((r) => r.label as string);
  const finance = (await db.query("select id, is_on from public.departments where school_id = $1 and built_in_key = 'finance'", [schoolId])).rows[0];
  const canSignIn = finance
    ? (
        await db.query(
          `select st.full_name from public.department_members m join public.staff st on st.id = m.staff_id
            where m.department_id = $1 and m.valid_from <= $2::date and (m.valid_to is null or m.valid_to >= $2::date)
              and st.user_id is not null and (st.left_on is null or st.left_on >= $2::date)
            order by st.full_name`,
          [finance.id, today],
        )
      ).rows.map((r) => r.full_name as string)
    : [];
  return {
    sections: { inRahat: n.sections as number, inList: lists.sections },
    staff: { inRahat: n.staff as number, inList: lists.staff },
    children: { inRahat: n.children as number, inList: lists.children },
    sectionsWithoutClassTeacher: without,
    finance: { on: Boolean(finance?.is_on), canSignIn },
  };
}

/** One change of an application, as case_applied_changes keeps it. */
type Change = { id: string; position: number; table_name: string; row_key: { id?: unknown }; summary: string; before: Record<string, unknown> | null; after: Record<string, unknown> };

const isApplied = (t: string): t is AppliedTable => (APPLIED_TABLES as readonly string[]).includes(t);

/**
 * Puts back one row the batch wrote and that still reads as the batch left
 * it, or says why it stays: what the school did since depends on it.
 */
async function putBackOne(
  db: Sql,
  table: AppliedTable,
  id: string,
  before: Record<string, unknown> | null,
  office: unknown,
  applicationId: string,
): Promise<string | null> {
  if (table === "calendar_weeks" || table === "calendar_days") return putBackCalendar(db, table, id);
  if (table === "school_settings") {
    // As it was: the value it had, or no choice of the school's at all, which reads as Rahat's own default.
    if (before === null) await db.query("delete from public.school_settings where id = $1", [id]);
    else await db.query("update public.school_settings set value = $2 where id = $1", [id, JSON.stringify(before.value)]);
    return null;
  }
  if (table === "rahat_skills") {
    // One tied to its rule again goes back to the line it had; one the batch added is stopped, never deleted: what
    // someone did with it stays on record.
    if (before !== null) {
      await db.query("update public.rahat_skills set rulebook_id = $2 where id = $1", [id, before.rulebook_id]);
      return null;
    }
    await db.query("update public.rahat_skills set status = 'stopped', stopped_at = now() where id = $1", [id]);
    return null;
  }
  if (table === "school_rulebook") {
    // A skill of the school's own by now goes by this line: without it nobody could use the skill.
    if ((await db.query("select 1 from public.rahat_skills where rulebook_id = $1 and status = 'active'", [id])).rows.length > 0) return APPLY_DB_WORDS.skillInUse;
    // Taken out, never deleted.
    await db.query("update public.school_rulebook set removed_at = now() where id = $1", [id]);
    return null;
  }
  if (table === "department_members") {
    // The member's jobs would go with the membership.
    if ((await db.query("select 1 from public.department_member_jobs where member_id = $1", [id])).rows.length > 0) return APPLY_DB_WORDS.holdsJob;
    const member = (await db.query("select department_id from public.department_members where id = $1", [id])).rows[0]!;
    await db.query("savepoint put_back_member");
    await db.query("delete from public.department_members where id = $1", [id]);
    // A department that is on always has somebody in it.
    const empty = (
      await db.query("select d.is_on and public.department_first_empty_day(d.id) is not null as empty from public.departments d where d.id = $1", [member.department_id])
    ).rows[0]?.empty;
    if (empty === true) {
      await db.query("rollback to savepoint put_back_member");
      return APPLY_DB_WORDS.wouldBeEmpty;
    }
    await db.query("release savepoint put_back_member");
    return null;
  }
  // A department the batch switched on: off again, unless another department's work now comes to it, or one
  // of its members was given one of its jobs since. Changes go back newest first, so this comes before the
  // members' own rows. A job held from before the plan was applied does not count: switching a department off
  // keeps its members and their jobs, so it was there when Finance was off.
  const takes = (await db.query("select name from public.departments where work_goes_to = $1 order by name", [id])).rows.map((r) => r.name as string);
  if (takes.length > 0) return APPLY_DB_WORDS.takesWork(takes.join(", "));
  const jobHeld = await db.query(
    `select 1 from public.department_member_jobs mj join public.department_members m on m.id = mj.member_id
      where m.department_id = $1 and mj.created_at >= (select a.added_at from public.case_applications a where a.id = $2) limit 1`,
    [id, applicationId],
  );
  if (jobHeld.rows.length > 0) return APPLY_DB_WORDS.holdsJob;
  const wasOn = before?.is_on === true;
  const target = wasOn
    ? null
    : ((await db.query("select id from public.departments where id = $1 and is_on", [before?.work_goes_to ?? null])).rows[0]?.id ?? office);
  await db.query("update public.departments set is_on = $2, work_goes_to = $3 where id = $1", [id, wasOn, target]);
  return null;
}

/**
 * Puts back the plan that stands applied to the school at `slug`, as one
 * step: every change in the opposite order to the one it was written in.
 */
export async function putBackPlan(db: Sql, slug: string): Promise<PutBackResult> {
  try {
    return await inTransaction(db, async () => {
      const read = await readSchoolCase(db, slug);
      if ("why" in read) throw new Refused(read.why);
      const standing = (
        await db.query("select id from public.case_applications where case_id = $1 and put_back_at is null for update", [read.caseId])
      ).rows[0];
      if (!standing) throw new Refused(APPLY_DB_WORDS.nothingApplied);
      const applicationId = standing.id as string;
      const changes = (
        await db.query(
          "select id, position, table_name, row_key, summary, before, after from public.case_applied_changes where application_id = $1 order by position desc",
          [applicationId],
        )
      ).rows as unknown as Change[];

      // The Office takes a department's work when it is switched off again and the department that took it before is off now (null means the Office).
      const office = (await db.query("select id from public.departments where school_id = $1 and built_in_key = 'office'", [read.schoolId])).rows[0]?.id ?? null;
      const putBack: string[] = [];
      const leftAsItIs: { summary: string; why: string }[] = [];
      /** Puts one change back, or says how it is left: changed since, or kept on purpose, with why. */
      const back = async (ch: Change): Promise<{ as: "changed_since" | "kept"; why: string } | null> => {
        const changed = { as: "changed_since", why: APPLY_DB_WORDS.changedSince } as const;
        // The staff and children a plan loaded stay, marked as loaded by it (the owner, 28 November 2026).
        if (ch.table_name === LISTS_TABLE) return { as: "kept", why: LIST_WORDS.stay };
        if (ch.table_name === NEEDS_TABLE) return { as: "kept", why: WEEK_WORDS.needsStay };
        if (ch.table_name === WEEK_TABLE) {
          const week = await putBackWeek(db, ch.after);
          return week === "off" ? null : week === "changed" ? changed : { as: "kept", why: week.why };
        }
        if (!isApplied(ch.table_name) || typeof ch.row_key.id !== "string") throw new Error(`a batch never writes ${ch.table_name}`);
        const now = await rowOf(db, ch.table_name, ch.row_key.id);
        if (now === null || !(await sameAsApplied(db, now, ch.after))) return changed;
        const why = await putBackOne(db, ch.table_name, ch.row_key.id, ch.before, office, applicationId);
        return why === null ? null : { as: "kept", why };
      };
      for (const ch of changes) {
        const left = await back(ch);
        if (left !== null) {
          // The record holds only 'put_back' and 'changed_since', so a row left because the school now depends
          // on it is not marked: its why goes to the team in the answer. A value of its own, and the why, come
          // with a migration before the team's screen of the record (A13).
          if (left.as === "changed_since") await db.query("update public.case_applied_changes set put_back = 'changed_since' where id = $1", [ch.id]);
          leftAsItIs.push({ summary: ch.summary, why: left.why });
          continue;
        }
        await db.query("update public.case_applied_changes set put_back = 'put_back' where id = $1", [ch.id]);
        putBack.push(ch.summary);
      }
      await db.query("update public.case_applications set put_back_at = now() where id = $1", [applicationId]);
      return { ok: true as const, applicationId, putBack, leftAsItIs };
    });
  } catch (e) {
    if (e instanceof Refused) return { ok: false, why: e.message };
    throw e;
  }
}
