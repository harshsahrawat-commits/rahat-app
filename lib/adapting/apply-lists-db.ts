/**
 * Loading a school's own staff list and student list when its week-two plan
 * is applied (docs/adapting-plan.md, section 5.5; called by applyPlan() in
 * ./apply-db.ts, inside its one transaction). ./apply-lists.ts decides who on
 * a list the school does not have yet; this reads what the school holds,
 * makes those records into a package and loads it with the loader's import
 * code (scripts/school-import/school-import.mjs), so a list goes in exactly
 * as a package does: every record through the tables' own rules, each noted
 * in import_records. That note, under the reading's own source, is how staff
 * and children the plan loaded stay marked as loaded by it after a put back
 * (the owner, 28 November 2026).
 *
 * ALL OR NOTHING. The loader leaves a refused record out and goes on; a plan
 * does not: one refused record and nothing of the plan stays, with each
 * refusal named, because the heads agreed to the whole list.
 *
 * The package is written to a folder only this process can read and removed
 * at once, whatever happens: it holds children's records.
 */

import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Client } from "pg";
import { renumber } from "@/app/[school]/admin/classes/helpers";
import { LoadRefusal } from "@/scripts/school-import/db.mjs";
import { FORMAT } from "@/scripts/school-import/package.mjs";
import { importPackage } from "@/scripts/school-import/school-import.mjs";
import type { ListTallies, ReadingInPlan } from "./apply";
import {
  LIST_WORDS,
  addedLine,
  listedChild,
  orderWithAdded,
  sessionHeld,
  staffMember,
  staffToLoad,
  studentsToLoad,
  type Added,
  type ChildHeld,
  type ClassHeld,
  type ListName,
  type ParentHeld,
  type SectionHeld,
  type SessionHeld,
  type StaffMember,
  type StudentRecords,
} from "./apply-lists";
import type { Sql } from "./apply-db";
import { keptProposal } from "./case-reading";
import { readStudentListAgain } from "./list-again";
import type { StaffListProposal, StudentListProposal } from "./list-proposals";

/** Fetches a file of the case by where it is stored; throws when it cannot. */
export type FetchFile = (storagePath: string) => Promise<Buffer>;

/** What one list added, for the record of what the plan changed. */
export type ListChange = { source: string; summary: string; added: Added };
export type ListsLoaded = { ok: true; changes: ListChange[]; notes: string[]; inLists: ListTallies } | { ok: false; why: string };

type School = { id: string; slug: string; name: string };
type OpenList = { source: string } & ({ kind: "staff_list"; proposal: StaffListProposal } | { kind: "student_list"; proposal: StudentListProposal; records: StudentRecords });

/** Where a reading's records are noted in import_records: a source of its own for each reading. */
export const sourceOf = (readingId: string) => `plan-${readingId.replaceAll("-", "")}`;

const jsonLines = (text: string | undefined) => (text ?? "").split("\n").filter((l) => l !== "").map((l) => JSON.parse(l) as never);

/** The plan's lists, staff first, each opened and checked before anything is written. */
async function openLists(db: Sql, readings: readonly ReadingInPlan[], fetchFile: FetchFile | undefined): Promise<{ ok: true; lists: OpenList[] } | { ok: false; why: string }> {
  const lists: OpenList[] = [];
  for (const kind of ["staff_list", "student_list"] as const) {
    for (const reading of readings.filter((r) => r.kind === kind)) {
      const source = sourceOf(reading.id);
      const kept = keptProposal(kind, reading.body);
      if (kept?.kind === "staff_list") {
        lists.push({ source, kind: "staff_list", proposal: kept });
        continue;
      }
      if (kept?.kind !== "student_list") return { ok: false, why: LIST_WORDS.notKept(kind === "staff_list" ? "staff list" : "student list") };
      const files = (
        await db.query(
          `select f.storage_path, f.content_type, f.sha256 from public.case_files f join public.case_proposals p on p.source_id = f.source_id where p.id = $1 order by f.part_no`,
          [reading.id],
        )
      ).rows as { storage_path: string; content_type: string; sha256: string }[];
      if (files.length !== 1) return { ok: false, why: LIST_WORDS.changed };
      let bytes: Buffer;
      try {
        if (!fetchFile) throw new Error("no way to fetch a file was given");
        bytes = await fetchFile(files[0]!.storage_path);
      } catch (error) {
        console.error("[plan] fetching a student list failed:", error instanceof Error ? error.message : error);
        return { ok: false, why: LIST_WORDS.noFile };
      }
      const again = await readStudentListAgain(kept, files[0]!, bytes);
      if (!again.ok) return { ok: false, why: LIST_WORDS[again.why] };
      const f = again.files;
      const [session] = jsonLines(f["sessions.jsonl"]);
      lists.push({
        source,
        kind: "student_list",
        proposal: kept,
        records: {
          session: session!,
          classes: jsonLines(f["classes.jsonl"]),
          sections: jsonLines(f["sections.jsonl"]),
          children: jsonLines(f["children.jsonl"]),
          places: jsonLines(f["places.jsonl"]),
          guardians: jsonLines(f["guardians.jsonl"]),
          guardian_links: jsonLines(f["guardian_links.jsonl"]),
          sharedContacts: again.sharedContacts,
        },
      });
    }
  }
  return { ok: true, lists };
}

/** The rows a reading loaded, now or an earlier time: the list's record → the row in Rahat. */
export async function loadedBy(db: Sql, schoolId: string, source: string, kind: string): Promise<Map<string, string>> {
  const got = await db.query("select source_id, rahat_id from public.import_records where school_id = $1 and source = $2 and kind = $3", [schoolId, source, kind]);
  return new Map(got.rows.map((r) => [r.source_id as string, r.rahat_id as string]));
}

/**
 * Whom the plan's lists of one kind other than this one loaded and the
 * school has taken out since, as those lists write them, each under the row
 * they were in Rahat.
 */
async function takenOutBy<L extends OpenList, T extends { id: string }>(db: Sql, schoolId: string, lists: readonly L[], here: L, kind: "staff" | "children", inRahat: readonly { id: string }[], people: (list: L) => readonly T[]): Promise<T[]> {
  const still = new Set(inRahat.map((h) => h.id));
  const out: T[] = [];
  for (const list of lists) {
    if (list === here) continue;
    const loaded = await loadedBy(db, schoolId, list.source, kind);
    for (const p of people(list)) {
      const row = loaded.get(p.id);
      if (row !== undefined && !still.has(row)) out.push({ ...p, id: row });
    }
  }
  return out;
}

/** Each listed child's admission number as Rahat compares it. */
async function numbersOf(db: Sql, children: StudentRecords["children"]): Promise<Map<string, string>> {
  const got = await db.query("select x.id, public.normalize_admission_no(x.number) as number from unnest($1::text[], $2::text[]) as x(id, number)", [
    children.map((c) => c.id),
    children.map((c) => c.admission_no ?? null),
  ]);
  return new Map(got.rows.flatMap((r) => (r.number === null ? [] : [[r.id as string, r.number as string] as const])));
}

const recordWords: Readonly<Record<string, string>> = { sessions: "session", classes: "Class", sections: "Section", staff: "", children: "", places: "", guardians: "parent", guardian_links: "" };

/** What a refused record is called for the Rahat team: the words on the list, never the record's id. */
function refusedWords(records: Record<string, unknown[]>, kind: string, key: string, problem: string): string {
  const find = (k: string, id: unknown) => (records[k] ?? []).find((r) => (r as { id: unknown }).id === id) as Record<string, unknown> | undefined;
  const record = find(kind, key);
  const child = kind === "places" || kind === "guardian_links" ? find("children", record?.child) : undefined;
  const name = String((child ?? record)?.full_name ?? (child ?? record)?.name ?? key);
  // The rule's own words, without the row's id at their end.
  return `${`${recordWords[kind] ?? kind} ${name}`.trim()}: ${problem.replace(/ \([a-z ]+ [0-9a-f-]{36}\)$/, "")}`;
}

/** Loads one list's records inside the open transaction; a refusal names each record a rule refused. */
async function loadRecords(
  db: Sql,
  school: School,
  source: string,
  list: ListName,
  records: Record<string, unknown[]>,
  known: Record<string, Map<string, string>>,
  today: string,
  keepSession: boolean,
): Promise<{ ok: true; added: Added } | { ok: false; why: string }> {
  // A package always holds its sessions and Classes, if only as empty files.
  const all: Record<string, unknown[]> = { sessions: [], classes: [], ...records };
  const dir = await mkdtemp(join(tmpdir(), "rahat-plan-"));
  try {
    const manifest = { format: FORMAT, source, school: { name: school.name, slug: school.slug }, files: Object.fromEntries(Object.entries(all).map(([kind, rows]) => [kind, rows.length])) };
    await writeFile(join(dir, "package.json"), JSON.stringify(manifest), { mode: 0o600 });
    for (const [kind, rows] of Object.entries(all)) await writeFile(join(dir, `${kind}.jsonl`), rows.map((r) => `${JSON.stringify(r)}\n`).join(""), { mode: 0o600 });
    const report = await importPackage(db as Client, dir, { upTo: today, inside: true, keepSession, known });
    if (report.problems.length > 0) {
      // A record left out only because the one it names was refused says nothing new.
      const own = report.problems.filter((p) => !/ was not loaded$/.test(p.problem));
      const shown = (own.length > 0 ? own : report.problems).slice(0, 20).map((p) => `  ${refusedWords(all, p.kind, p.key, p.problem)}`);
      return { ok: false, why: [LIST_WORDS.refused(list), ...shown].join("\n") };
    }
    const added: Added = {};
    for (const kind of ["staff", "sessions", "classes", "sections", "children", "places", "guardians"] as const) {
      const n = report.tallies[kind]?.loaded ?? 0;
      if (n > 0) added[kind] = n;
    }
    return { ok: true, added };
  } catch (error) {
    if (error instanceof LoadRefusal) return { ok: false, why: `${LIST_WORDS.refused(list)}\n  ${error.message}` };
    throw error;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** The rows of a reading that did not fit, by their numbers in the sheet, and whether the list was longer than is read. */
function fitNotes(list: ListName, proposal: StaffListProposal | StudentListProposal): string[] {
  const rows = [...new Set(proposal.problems.map((p) => p.row))].sort((a, b) => a - b);
  return [...(rows.length > 0 ? [LIST_WORDS.didNotFit(list, rows)] : []), ...(proposal.cutShort ? [LIST_WORDS.cutShort(list)] : [])];
}

/** The school's Classes in its order. */
async function classesNow(db: Sql, schoolId: string): Promise<(ClassHeld & { sort_order: number })[]> {
  const got = await db.query(`select id, name, short_name as "shortName", standard_level as level, sort_order from public.class_levels where school_id = $1 order by sort_order, name`, [schoolId]);
  return got.rows as (ClassHeld & { sort_order: number })[];
}

/** Puts the Classes a list added in their place among the school's own, and numbers them all 1, 2, 3 … as Classes & Sections does. */
async function placeAdded(db: Sql, schoolId: string, before: readonly ClassHeld[]): Promise<void> {
  const now = await classesNow(db, schoolId);
  for (const c of renumber(now, orderWithAdded(now, new Set(before.map((b) => b.id))))) {
    await db.query("update public.class_levels set sort_order = $3 where id = $1 and school_id = $2", [c.id, schoolId, c.sort_order]);
  }
}

/** What the school holds for a student list to be set against, its children and Sections as they stand in the list's session. */
async function schoolHeld(db: Sql, schoolId: string, session: string | null, today: string) {
  const classes = await classesNow(db, schoolId);
  const sections = (await db.query(`select id, class_level_id as "classId", name from public.sections where school_id = $1 and session_id = $2`, [schoolId, session])).rows;
  // A child entered by mistake (every admission marked so) is not one the school has. One whose last day is recorded and still ahead is at the school until then.
  const children = (
    await db.query(
      `select s.id, s.full_name as name, public.normalize_admission_no(s.admission_no) as number, s.date_of_birth::text as "bornOn",
              (select e.section_id from public.enrollments e
                where e.student_id = s.id and e.session_id = $2 and e.status <> 'entered_in_error'
                order by e.valid_from desc, e.valid_to desc nulls first limit 1) as section,
              (select jsonb_build_object('id', a.id, 'admittedOn', a.admitted_on, 'leftOn', a.left_on) from public.student_admissions a
                where a.student_id = s.id and a.entered_in_error_at is null and (a.left_on is null or a.left_on >= $3::date)
                order by a.admitted_on desc limit 1) as admission,
              exists (select 1 from public.student_guardians sg where sg.student_id = s.id and sg.denied_at is null) as "hasParent"
         from public.students s
        where s.school_id = $1 and s.archived_at is null
          and exists (select 1 from public.student_admissions a where a.student_id = s.id and a.entered_in_error_at is null)`,
      [schoolId, session, today],
    )
  ).rows;
  // The email a parent signs in with is the one they have proved is theirs; what a family changed on a parent's record is only what the family says.
  const parents = (
    await db.query(
      `select g.id, g.full_name as name, g.phone, g.email,
              case when g.user_id is not null then jsonb_build_object('email', u.email) end as "signIn",
              exists (select 1 from public.family_detail_changes c where c.guardian_id = g.id and c.field in ('parent_name', 'parent_phone')) as "changedByFamily"
         from public.guardians g left join auth.users u on u.id = g.user_id
        where g.school_id = $1 order by g.created_at, g.id`,
      [schoolId],
    )
  ).rows;
  return { session, classes, sections: sections as SectionHeld[], children: children as ChildHeld[], parents: parents as ParentHeld[] };
}

/**
 * Loads the lists among the plan's readings into the school, in the
 * transaction the caller has open: the staff lists, then the student lists,
 * one after another, so a second list finds whom the first one brought in.
 */
export async function loadLists(db: Sql, school: School, readings: readonly ReadingInPlan[], today: string, fetchFile?: FetchFile): Promise<ListsLoaded> {
  const opened = await openLists(db, readings, fetchFile);
  if (!opened.ok) return opened;
  const changes: ListChange[] = [];
  const notes: string[] = [];
  const note = (source: string, list: ListName, added: Added, session: string | null) => {
    const summary = addedLine(list, added, session);
    if (summary !== null) changes.push({ source, summary, added });
  };
  // Who the lists name, each person once however many lists name them.
  let staff: Set<string> | null = null;
  // The session the school made current before the plan is its own choice; a school with none gets the one holding today.
  const currentSession = async () =>
    (await db.query("select a.id, a.name from public.schools s join public.academic_sessions a on a.id = s.current_session_id where s.id = $1", [school.id])).rows[0] as { id: string; name: string } | undefined;
  const chosen = (await currentSession()) ?? null;
  const students: { session: string | null; name: string; children: Set<string>; sections: Set<string> }[] = [];

  const staffLists = opened.lists.filter((l) => l.kind === "staff_list");
  const studentLists = opened.lists.filter((l) => l.kind === "student_list");
  const numbersIn = new Map<OpenList, Map<string, string>>();
  for (const l of studentLists) numbersIn.set(l, await numbersOf(db, l.records.children));

  for (const list of opened.lists) {
    const { source } = list;
    if (list.kind === "staff_list") {
      const kinds = new Map(
        (await db.query("select built_in_key, name from public.staff_kinds where school_id = $1 and built_in_key is not null", [school.id])).rows.map((k) => [k.built_in_key as string, k.name as string]),
      );
      const held = (
        await db.query(
          `select st.id, st.full_name as name, st.email, st.phone, k.built_in_key as kind, st.left_on::text as "leftOn", st.role = 'admin' as admin
             from public.staff st left join public.staff_kinds k on k.id = st.kind_id where st.school_id = $1 order by st.created_at, st.id`,
          [school.id],
        )
      ).rows as unknown as StaffMember[];
      const takenOut = await takenOutBy(db, school.id, staffLists, list, "staff", held, (l) => l.proposal.records.map(staffMember));
      const who = staffToLoad(list.proposal.records, held, await loadedBy(db, school.id, source, "staff"), takenOut, today, (key) => kinds.get(key) ?? key);
      if (!who.ok) return who;
      if (who.records.length > 0) {
        const loaded = await loadRecords(db, school, source, "staff list", { staff: who.records }, {}, today, true);
        if (!loaded.ok) return loaded;
        note(source, "staff list", loaded.added, null);
      }
      const now = new Map([...(await loadedBy(db, school.id, source, "staff")), ...who.removed, ...who.there]);
      staff ??= new Set();
      // The count leaves the school's admin aside, on the list as in Rahat. Someone who may have been taken out is on the list and not in Rahat.
      const admins = new Set(held.filter((h) => h.admin).map((h) => h.id));
      for (const r of list.proposal.records) if ((r.left_on === undefined || r.left_on >= today) && !admins.has(now.get(r.id) ?? "")) staff.add(now.get(r.id) ?? `${source}|${r.id}`);
      notes.push(...who.notes, ...fitNotes("staff list", list.proposal));
      continue;
    }

    const { records } = list;
    const sessions = (await db.query(`select id, name, starts_on::text as "startsOn", ends_on::text as "endsOn" from public.academic_sessions where school_id = $1`, [school.id])).rows as unknown as SessionHeld[];
    const session = sessionHeld(records.session, sessions);
    if (!session.ok) return session;
    const numbers = numbersIn.get(list)!;
    const held = await schoolHeld(db, school.id, session.id, today);
    const before = {
      children: await loadedBy(db, school.id, source, "children"),
      guardians: await loadedBy(db, school.id, source, "guardians"),
      classes: await loadedBy(db, school.id, source, "classes"),
      sections: await loadedBy(db, school.id, source, "sections"),
    };
    const takenOut = await takenOutBy(db, school.id, studentLists, list, "children", held.children, (l) => l.records.children.map((c) => listedChild(c, numbersIn.get(l)!)));
    const who = studentsToLoad(records, held, numbers, before, takenOut, today);
    if (!who.ok) return who;
    if (Object.keys(who.records).length > 0) {
      const loaded = await loadRecords(db, school, source, "student list", who.records, who.known, today, chosen !== null);
      if (!loaded.ok) return loaded;
      if (loaded.added.classes) await placeAdded(db, school.id, held.classes);
      note(source, "student list", loaded.added, records.session.name);
    }
    const now = new Map([...(await loadedBy(db, school.id, source, "children")), ...who.removed, ...who.there]);
    const sectionNow = new Map([...(await loadedBy(db, school.id, source, "sections")), ...who.known.sections!]);
    students.push({
      session: session.id ?? (await loadedBy(db, school.id, source, "sessions")).get(records.session.id) ?? null,
      name: records.session.name,
      // One who waits is on the list and not in Rahat: counted by what the list says of them.
      children: new Set(records.children.map((c) => now.get(c.id) ?? `${numbers.get(c.id) ?? ""}|${c.full_name}|${c.date_of_birth ?? ""}`)),
      sections: new Set(records.sections.map((s) => sectionNow.get(s.id) ?? s.id)),
    });
    notes.push(...who.notes, ...fitNotes("student list", list.proposal));
  }

  // Children and Sections are counted in the school's current session, so only its lists say how many there should be.
  const current = await currentSession();
  const ofNow = students.filter((s) => s.session !== null && s.session === current?.id);
  if (current) for (const s of students) if (s.session !== current.id) notes.push(LIST_WORDS.notCurrent(s.name, current.name));
  const union = (sets: Set<string>[]) => (sets.length === 0 ? null : new Set(sets.flatMap((s) => [...s])).size);
  return { ok: true, changes, notes, inLists: { staff: staff?.size ?? null, sections: union(ofNow.map((s) => s.sections)), children: union(ofNow.map((s) => s.children)) } };
}
