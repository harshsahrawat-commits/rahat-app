#!/usr/bin/env node
// scripts/school-import/school-import.mjs
//
// Writes a package (docs/school-import-format.md) into a school that
// school:create made, in a database on this machine, through the same table
// rules and guards the screens meet. Nobody is signed in, so the guards let
// the package's own moments stand (who marked a register and when, when a test
// was published), as they do for the register and tests already.
//
//   npm run school:import -- <folder> [--up-to 2026-10-30]
//
// The school's shape loads in full; what happened (the register, tests,
// marks, remarks, notices, children joining and leaving) stops at the loading
// day, today in India unless --up-to gives another (the owner, 30 October
// 2026). Every record written is noted in import_records, so a second run
// skips what is there and a stopped load is finished by running it again.
// A record a rule refuses is listed with its kind and id and left out.

import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import { LoadRefusal, connectLocal, describeUrl } from "./db.mjs";
import { KINDS, MAX_PROBLEMS, PackageRefusal, checkPackage, indiaDay, isDate, readRecords } from "./package.mjs";

const USAGE = `Usage:
  npm run school:import -- <folder> [--up-to YYYY-MM-DD]

Environment: DATABASE_URL, a database on this machine.`;

/** Records written in one transaction; a refused one is found by writing them again one at a time. */
const CHUNK = 500;
/** Register lines and marks written in one statement. */
const BATCH = 5000;

/** A record the loader leaves out before writing it, for a reason it can name. */
class LoadProblem extends Error {}

/** @param {unknown} e  An error Postgres raised (a rule refused a row), not a fault in this script. */
function isDbError(e) {
  return e instanceof Error && typeof (/** @type {any} */ (e).code) === "string" && /^[0-9A-Z]{5}$/.test(/** @type {any} */ (e).code);
}

/** @param {unknown} e */
function isProblem(e) {
  return e instanceof LoadProblem || isDbError(e);
}

/** Today's date in India. */
export function todayInIndia(now = new Date()) {
  return indiaDay(now.toISOString());
}

/**
 * Read the command line.
 * @param {string[]} argv
 * @param {Date} [now]
 * @returns {{ dir: string, upTo: string }}
 */
export function parseImportArgs(argv, now = new Date()) {
  /** @type {string | undefined} */
  let dir;
  let upTo = todayInIndia(now);
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--up-to") {
      const value = argv[i + 1];
      if (!value || !isDate(value)) throw new LoadRefusal(`--up-to needs a date like 2026-10-30\n${USAGE}`);
      upTo = value;
      i += 1;
    } else if (a.startsWith("--")) {
      throw new LoadRefusal(`unknown flag ${a}\n${USAGE}`);
    } else if (dir) {
      throw new LoadRefusal(`one folder at a time\n${USAGE}`);
    } else {
      dir = a;
    }
  }
  if (!dir) throw new LoadRefusal(`give the package's folder\n${USAGE}`);
  return { dir, upTo };
}

/**
 * @typedef {{ loaded: number, there: number, waiting: number, leftOut: number }} Tally
 * @typedef {{ kind: string, key: string, problem: string }} LoadNote
 * @typedef {{ tallies: Record<string, Tally>, problems: LoadNote[], more: number }} Report
 * @typedef {{ id: string, also?: Array<[string, string, string]> }} Written
 */

/** What one run knows: the school, the package's records and the Rahat rows they became. */
class Load {
  /**
   * @param {import("pg").Client} db
   * @param {string} schoolId
   * @param {string} dir
   * @param {string} source
   * @param {string} upTo
   * @param {Record<string, any[]>} records
   * @param {Record<string, number>} files
   * @param {boolean} [inside]  true when the caller has a transaction open, which alone decides whether anything stays
   * @param {boolean} [keepSession]  true to leave the school's current session as it is
   */
  constructor(db, schoolId, dir, source, upTo, records, files, inside = false, keepSession = false) {
    this.db = db;
    this.schoolId = schoolId;
    this.dir = dir;
    this.source = source;
    this.upTo = upTo;
    this.records = records;
    this.files = files;
    this.inside = inside;
    this.keepSession = keepSession;
    /** @type {Map<string, Map<string, string>>} package kind → package id → Rahat id */
    this.ids = new Map();
    /** @type {Record<string, Tally>} */
    this.tallies = {};
    /** @type {LoadNote[]} */
    this.problems = [];
    this.more = 0;
    /** @type {Map<string, any>} */
    this.childById = new Map((records.children ?? []).map((c) => [c.id, c]));
  }

  /** A step written whole or not at all: a transaction of its own, or, inside the caller's, a savepoint. */
  async begin() {
    await this.db.query(this.inside ? "savepoint step" : "begin");
  }

  async commit() {
    await this.db.query(this.inside ? "release savepoint step" : "commit");
  }

  async rollback() {
    if (!this.inside) return void (await this.db.query("rollback"));
    await this.db.query("rollback to savepoint step");
    await this.db.query("release savepoint step");
  }

  /** @param {string} kind */
  idsOf(kind) {
    let m = this.ids.get(kind);
    if (!m) this.ids.set(kind, (m = new Map()));
    return m;
  }

  /** @param {string} kind @param {string | null | undefined} sourceId */
  ref(kind, sourceId) {
    return sourceId == null ? null : (this.idsOf(kind).get(sourceId) ?? null);
  }

  /**
   * The Rahat row a reference names, or the record is left out.
   * @param {string} kind @param {string} sourceId @param {string} field
   */
  need(kind, sourceId, field) {
    const id = this.ref(kind, sourceId);
    if (!id) throw new LoadProblem(`${field} ${sourceId} was not loaded`);
    return id;
  }

  /** @param {string | null | undefined} refs @param {string} kind @param {string} field */
  needAll(kind, refs, field) {
    return (Array.isArray(refs) ? refs : []).map((r) => this.need(kind, r, field));
  }

  /** @param {string} kind */
  tally(kind) {
    return (this.tallies[kind] ??= { loaded: 0, there: 0, waiting: 0, leftOut: 0 });
  }

  /** @param {string} kind @param {string} key @param {unknown} e */
  leaveOut(kind, key, e) {
    this.tally(kind).leftOut += 1;
    const problem = e instanceof Error ? e.message : String(e);
    if (this.problems.length < MAX_PROBLEMS) this.problems.push({ kind, key, problem });
    else this.more += 1;
  }

  /** True when a moment falls after the loading day, in India. @param {string | null | undefined} moment */
  after(moment) {
    return !!moment && indiaDay(moment) > this.upTo;
  }

  /** A child whose admission is after the loading day waits, with everything about them. @param {string} childId */
  childWaits(childId) {
    return (this.childById.get(childId)?.admitted_on ?? "") > this.upTo;
  }

  /** The moment the release history and mark stamps take, with nobody signed in (migration 20261030210000). @param {string | null} moment */
  async setMoment(moment) {
    await this.db.query("select set_config('rahat.load_moment', $1, true)", [moment ?? ""]);
  }
}

/**
 * Note the Rahat rows a transaction wrote, in the same transaction.
 * @param {Load} L @param {Array<[string, string, string]>} rows  [kind, package id, Rahat id]
 */
async function note(L, rows) {
  if (rows.length === 0) return;
  await L.db.query(
    `insert into public.import_records (school_id, source, kind, source_id, rahat_id)
     select $1, $2, x.kind, x.source_id, x.rahat_id
       from unnest($3::text[], $4::text[], $5::uuid[]) as x(kind, source_id, rahat_id)`,
    [L.schoolId, L.source, rows.map((r) => r[0]), rows.map((r) => r[1]), rows.map((r) => r[2])],
  );
}

/**
 * Write a chunk of records in one transaction. If any is refused, the chunk
 * is undone and written again one record at a time, each under its own
 * savepoint, so only the refused ones are left out.
 * @param {Load} L @param {string} kind
 * @param {Array<{ key: string, r: any }>} chunk
 * @param {(r: any) => Promise<Written>} write
 */
async function writeChunk(L, kind, chunk, write) {
  const { db } = L;
  /** @type {Array<[string, string, string]>} */
  let written = [];
  let loaded = 0;
  const remember = (/** @type {string} */ key, /** @type {Written} */ out) => {
    /** @type {Array<[string, string, string]>} */
    const rows = [...(out.id ? /** @type {Array<[string, string, string]>} */ ([[kind, key, out.id]]) : []), ...(out.also ?? [])];
    for (const [k, s, id] of rows) L.idsOf(k).set(s, id);
    written.push(...rows);
    if (out.id) loaded += 1;
  };
  const forget = () => {
    for (const [k, s] of written) L.idsOf(k).delete(s);
    written = [];
    loaded = 0;
  };
  await L.begin();
  try {
    await db.query("savepoint chunk");
    try {
      for (const { key, r } of chunk) remember(key, await write(r));
      await db.query("release savepoint chunk");
    } catch (e) {
      if (!isProblem(e)) throw e;
      await db.query("rollback to savepoint chunk");
      forget();
      for (const { key, r } of chunk) {
        await db.query("savepoint one");
        try {
          const out = await write(r);
          await db.query("release savepoint one");
          remember(key, out);
        } catch (err) {
          if (!isProblem(err)) throw err;
          await db.query("rollback to savepoint one");
          L.leaveOut(kind, key, err);
        }
      }
    }
    await L.setMoment(null);
    await note(L, written);
    await L.commit();
  } catch (e) {
    await L.rollback().catch(() => {});
    forget();
    throw e;
  }
  L.tally(kind).loaded += loaded;
}

/**
 * Load the records of one kind that are not loaded yet, in chunks.
 * @param {Load} L @param {string} kind @param {any[]} records
 * @param {{ write: (r: any) => Promise<Written>, waits?: (r: any) => boolean, key?: (r: any) => string }} how
 */
async function loadKind(L, kind, records, how) {
  const t = L.tally(kind);
  const known = L.idsOf(kind);
  /** @type {Array<{ key: string, r: any }>} */
  const todo = [];
  for (const r of records) {
    const key = how.key ? how.key(r) : r.id;
    if (known.has(key)) t.there += 1;
    else if (how.waits?.(r)) t.waiting += 1;
    else todo.push({ key, r });
  }
  for (let i = 0; i < todo.length; i += CHUNK) await writeChunk(L, kind, todo.slice(i, i + CHUNK), how.write);
}

/**
 * A later step for records already loaded (a place ending, a child leaving, a
 * group closing), each under its own savepoint; a refusal is listed under the
 * record's kind.
 * @param {Load} L @param {string} kind @param {Array<{ key: string, r: any }>} items
 * @param {(r: any) => Promise<void>} step
 */
async function eachLoaded(L, kind, items, step) {
  const { db } = L;
  for (let i = 0; i < items.length; i += CHUNK) {
    await L.begin();
    try {
      for (const { key, r } of items.slice(i, i + CHUNK)) {
        await db.query("savepoint one");
        try {
          await step(r);
          await db.query("release savepoint one");
        } catch (err) {
          if (!isProblem(err)) throw err;
          await db.query("rollback to savepoint one");
          L.leaveOut(kind, key, err);
        }
      }
      await L.commit();
    } catch (e) {
      await L.rollback().catch(() => {});
      throw e;
    }
  }
}

/**
 * Bring records an earlier run loaded up to this loading day: what happened
 * to them since (a place ended, a remark was shared). One update each, which
 * changes nothing once it has been made, so it is safe to run every time.
 * @param {Load} L @param {string} kind @param {(r: any) => boolean} due
 * @param {string} sql  takes the Rahat id as $1
 * @param {(r: any) => unknown[]} args  the rest of the parameters
 */
async function catchUp(L, kind, due, sql, args) {
  const items = (L.records[kind] ?? []).filter((r) => L.ref(kind, r.id) && due(r)).map((r) => ({ key: r.id, r }));
  await eachLoaded(L, kind, items, async (r) => {
    await L.db.query(sql, [L.ref(kind, r.id), ...args(r)]);
  });
}

/** @param {Load} L @param {string} sql @param {unknown[]} params */
async function one(L, sql, params) {
  const { rows } = await L.db.query(sql, params);
  if (!rows[0]) throw new LoadProblem("nothing was written");
  return rows[0];
}

// ── the school's shape ───────────────────────────────────────────────────────

/** @param {Load} L */
async function loadSessions(L) {
  const S = L.schoolId;
  await loadKind(L, "sessions", L.records.sessions ?? [], {
    write: async (r) => {
      const { id } = await one(
        L,
        "insert into public.academic_sessions (school_id, name, starts_on, ends_on) values ($1, $2, $3, $4) returning id",
        [S, r.name, r.starts_on, r.ends_on],
      );
      for (const t of r.terms ?? []) {
        await L.db.query(
          "insert into public.session_terms (school_id, session_id, name, starts_on, ends_on) values ($1, $2, $3, $4, $5)",
          [S, id, t.name, t.starts_on, t.ends_on],
        );
      }
      return { id };
    },
  });
  // Rahat makes the first session it is given current; the package's own
  // current session, or the one holding the loading day, is the right one,
  // also on a later run whose loading day has moved into the next session.
  if (L.keepSession) return;
  const sessions = L.records.sessions ?? [];
  const current =
    sessions.find((r) => r.current === true) ?? sessions.find((r) => r.starts_on <= L.upTo && L.upTo <= r.ends_on);
  const id = current ? L.ref("sessions", current.id) : null;
  if (id) await L.db.query("update public.schools set current_session_id = $2 where id = $1 and current_session_id is distinct from $2", [S, id]);
}

/** @param {Load} L */
async function loadShape(L) {
  const S = L.schoolId;
  await loadSessions(L);

  await loadKind(L, "classes", L.records.classes ?? [], {
    write: async (r) =>
      one(
        L,
        "insert into public.class_levels (school_id, name, short_name, sort_order, standard_level) values ($1, $2, $3, $4, $5) returning id",
        [S, r.name, r.short_name, r.order, r.level ?? null],
      ),
  });

  await loadKind(L, "sections", L.records.sections ?? [], {
    write: async (r) =>
      one(
        L,
        "insert into public.sections (school_id, session_id, class_level_id, name, capacity) values ($1, $2, $3, $4, $5) returning id",
        [S, L.need("sessions", r.session, "session"), L.need("classes", r.class, "class"), r.name ?? null, r.capacity ?? null],
      ),
  });

  await loadKind(L, "subjects", L.records.subjects ?? [], {
    write: async (r) =>
      one(L, "insert into public.subjects (school_id, name, short_name) values ($1, $2, $3) returning id", [
        S,
        r.name,
        r.short_name ?? null,
      ]),
  });

  await loadKind(L, "class_subjects", L.records.class_subjects ?? [], {
    write: async (r) =>
      one(
        L,
        `insert into public.class_subjects (school_id, session_id, class_level_id, subject_id, taught_to, choice_block)
         values ($1, $2, $3, $4, $5, $6) returning id`,
        [
          S,
          L.need("sessions", r.session, "session"),
          L.need("classes", r.class, "class"),
          L.need("subjects", r.subject, "subject"),
          r.taught_to,
          r.choice_block ?? null,
        ],
      ),
  });

  // Each person's kind of account is one of the school's defaults, found by
  // its built-in key; a post title the school lacks is added under that kind.
  const kinds = new Map(
    (
      await L.db.query(
        "select built_in_key, id, base_role from public.staff_kinds where school_id = $1 and built_in_key is not null and status = 'active'",
        [S],
      )
    ).rows.map((k) => [k.built_in_key, k]),
  );
  await loadKind(L, "staff", L.records.staff ?? [], {
    write: async (r) => {
      let kind = kinds.get(r.kind);
      if (!kind) throw new LoadProblem(`the school has no ${r.kind} kind of account`);
      let designation = null;
      if (r.designation) {
        const found = await L.db.query(
          `select d.id, k.built_in_key as kind from public.staff_designations d left join public.staff_kinds k on k.id = d.kind_id
            where d.school_id = $1 and lower(d.name) = lower($2) and d.archived_at is null order by d.sort_order limit 1`,
          [S, r.designation],
        );
        // A package from before Driver and Marshal were user types (22 December
        // 2026) has them under support: their post title says which one they are.
        if (r.kind === "support" && ["driver", "marshal"].includes(found.rows[0]?.kind)) kind = kinds.get(found.rows[0].kind) ?? kind;
        designation =
          found.rows[0]?.id ??
          (
            await one(
              L,
              `insert into public.staff_designations (school_id, name, kind_id, sort_order)
               values ($1, $2, $3, (select coalesce(max(sort_order), 0) + 1 from public.staff_designations where school_id = $1))
               returning id`,
              [S, r.designation, kind.id],
            )
          ).id;
      }
      return one(
        L,
        `insert into public.staff (school_id, role, kind_id, designation_id, full_name, email, phone, joined_on, left_on)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning id`,
        [
          S,
          kind.base_role,
          kind.id,
          designation,
          r.full_name,
          r.email ?? null,
          r.phone ?? null,
          r.joined_on ?? null,
          // A person who leaves after the loading day has not left yet.
          r.left_on && r.left_on <= L.upTo ? r.left_on : null,
        ],
      );
    },
  });
  await catchUp(L, "staff", (r) => r.left_on && r.left_on <= L.upTo, "update public.staff set left_on = $2 where id = $1 and left_on is null", (r) => [
    r.left_on,
  ]);

  await loadKind(L, "responsibilities", L.records.responsibilities ?? [], {
    write: async (r) => {
      const classes = L.needAll("classes", r.classes, "class");
      return one(
        L,
        `insert into public.responsibility_assignments
           (school_id, staff_id, code, section_id, class_level_ids, subject_id, valid_from, valid_to, note)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning id`,
        [
          S,
          L.need("staff", r.staff, "staff"),
          r.code,
          r.section ? L.need("sections", r.section, "section") : null,
          classes.length ? classes : null,
          r.subject ? L.need("subjects", r.subject, "subject") : null,
          r.from,
          r.to ?? null,
          r.note ?? null,
        ],
      );
    },
  });

  // A whole-Section group is the one Rahat made from class_subjects; a custom
  // group is made as School set-up makes it, with its Sections.
  await loadKind(L, "groups", L.records.groups ?? [], {
    write: async (r) => {
      const subject = L.need("subjects", r.subject, "subject");
      const sections = L.needAll("sections", r.sections, "section");
      if (r.kind === "whole_section") {
        const found = await L.db.query(
          `select g.id from public.teaching_groups g
             join public.teaching_group_sections gs on gs.teaching_group_id = g.id and gs.school_id = g.school_id
            where g.school_id = $1 and g.kind = 'whole_section' and g.subject_id = $2 and gs.section_id = $3`,
          [S, subject, sections[0]],
        );
        if (!found.rows[0]) {
          throw new LoadProblem("Rahat has no whole-Section group for that Section and subject: its Class does not study the subject that session");
        }
        return { id: found.rows[0].id };
      }
      const session = L.need("sessions", r.session, "session");
      const { id } = await one(
        L,
        "insert into public.teaching_groups (school_id, session_id, subject_id, kind, name) values ($1, $2, $3, 'custom', $4) returning id",
        [S, session, subject, r.name],
      );
      for (const section of sections) {
        await L.db.query(
          "insert into public.teaching_group_sections (school_id, teaching_group_id, session_id, section_id) values ($1, $2, $3, $4)",
          [S, id, session, section],
        );
      }
      return { id };
    },
  });

  /** @type {Map<string, string>} group → the day it closed, as the package gives it */
  const closesOn = new Map((L.records.groups ?? []).filter((g) => g.closed_on).map((g) => [g.id, g.closed_on]));
  await loadKind(L, "teaching", L.records.teaching ?? [], {
    write: async (r) => {
      // The group's closing would take it off again (#1065), so it is named and left out instead of loaded.
      const closed = closesOn.get(r.group);
      if (closed && r.from > closed) throw new LoadProblem(`it begins after its group closed on ${closed}`);
      return one(
        L,
        `insert into public.teaching_assignments (school_id, staff_id, teaching_group_id, valid_from, valid_to, note)
         values ($1, $2, $3, $4, $5, $6) returning id`,
        [S, L.need("staff", r.staff, "staff"), L.need("groups", r.group, "group"), r.from, r.to ?? null, r.note ?? null],
      );
    },
  });
}

// ── the timetable ────────────────────────────────────────────────────────────

/**
 * The bell, the rooms and each Section's week, as School set-up's timetable
 * writes them (docs/timetable.md). The week is part of the school's shape,
 * known ahead like its groups, so it loads in full: a lesson runs from its
 * first day to its last whatever the loading day. lessons_guard() keeps every
 * rule of the grid: no teacher, room or whole Section in two places at once.
 * @param {Load} L
 */
async function loadTimetable(L) {
  const S = L.schoolId;
  await loadKind(L, "periods", L.records.periods ?? [], {
    write: async (r) =>
      one(
        L,
        "insert into public.timetable_periods (school_id, session_id, name, starts_at, ends_at) values ($1, $2, $3, $4, $5) returning id",
        [S, L.need("sessions", r.session, "session"), r.name, r.starts_at, r.ends_at],
      ),
  });
  await loadKind(L, "rooms", L.records.rooms ?? [], {
    write: async (r) => one(L, "insert into public.rooms (school_id, name) values ($1, $2) returning id", [S, r.name]),
  });
  await loadKind(L, "lessons", L.records.lessons ?? [], {
    write: async (r) =>
      one(
        L,
        `insert into public.lessons (school_id, session_id, period_id, weekday, teaching_group_id, staff_id, room_id, valid_from, valid_to)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning id`,
        [
          S,
          L.need("sessions", r.session, "session"),
          L.need("periods", r.period, "period"),
          r.weekday,
          L.need("groups", r.group, "group"),
          L.need("staff", r.staff, "staff"),
          r.room ? L.need("rooms", r.room, "room") : null,
          r.from,
          r.to ?? null,
        ],
      ),
  });
}

// ── the children and their families ─────────────────────────────────────────

/** @param {Load} L */
async function loadChildren(L) {
  const S = L.schoolId;
  const U = L.upTo;

  await loadKind(L, "children", L.records.children ?? [], {
    waits: (r) => r.admitted_on > U,
    write: async (r) => {
      const { id } = await one(
        L,
        `insert into public.students (school_id, full_name, admission_no, date_of_birth, father_name, mother_name)
         values ($1, $2, $3, $4, $5, $6) returning id`,
        [S, r.full_name, r.admission_no ?? null, r.date_of_birth ?? null, r.father_name ?? null, r.mother_name ?? null],
      );
      // The admission is open until the child's places are in: a place
      // cannot outlast the last day at school (enrollments_guard).
      const admission = await one(
        L,
        // The marks say which of the day and the Class the import filled in itself (#1895); only Rahat's own role may set them.
        `insert into public.student_admissions (school_id, student_id, admitted_on, class_level_id, admitted_on_filled_in, class_level_filled_in)
         values ($1, $2, $3, $4, $5, $6) returning id`,
        [S, id, r.admitted_on, L.need("classes", r.class_on_admission, "class_on_admission"), r.admitted_on_filled_in === true, r.class_on_admission_filled_in === true],
      );
      return { id, also: [["admissions", r.id, admission.id]] };
    },
  });

  // A child's exemptions from a subject are replayed while the child's places
  // are open: Rahat's whole-Section memberships give way to an exemption, and
  // come back the day after it ends, only in a place that is open
  // (sync_student_subjects). So an exemption begins while the place it starts
  // in is open, and ends while the first of the child's places to last
  // beyond its end is open: the place it began in, or the Section the child
  // moved to. One with no such place ends with the other subject choices below.
  /** @type {(a: any, b: any) => number} */
  const byFrom = (a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0);
  /** @type {Map<string, any[]>} */
  const exemptionsOf = new Map();
  for (const r of [...(L.records.subject_choices ?? [])].sort(byFrom)) {
    if (!r.exempt) continue;
    const list = exemptionsOf.get(r.child) ?? [];
    list.push(r);
    exemptionsOf.set(r.child, list);
  }
  /** @type {Map<string, any[]>} */
  const placesOf = new Map();
  for (const p of [...(L.records.places ?? [])].sort(byFrom)) {
    const list = placesOf.get(p.child) ?? [];
    list.push(p);
    placesOf.set(p.child, list);
  }
  /** @type {Map<string, any>} the place each exemption's end is replayed in */
  const endPlaceOf = new Map();
  for (const list of exemptionsOf.values()) {
    for (const x of list) {
      const place = x.to ? (placesOf.get(x.child) ?? []).find((p) => !p.to || x.to < p.to) : null;
      if (place) endPlaceOf.set(x.id, place);
    }
  }
  const startsIn = (/** @type {any} */ x, /** @type {any} */ place) =>
    x.child === place.child && x.from >= place.from && (!place.to || x.from <= place.to);
  const startingIn = (/** @type {any} */ place) =>
    (exemptionsOf.get(place.child) ?? []).filter((x) => startsIn(x, place) && x.from <= U);
  /** Its end is due by the loading day, in this place. @param {any} x @param {any} place */
  const endsIn = (x, place) => !!x.to && x.to <= U && endPlaceOf.get(x.id)?.id === place.id;
  /** Its end is due, in a place that is in. @param {any} x */
  const endsInLoadedPlace = (x) => {
    const place = endPlaceOf.get(x.id);
    return !!place && endsIn(x, place) && !!L.ref("places", place.id);
  };
  const endChoice = (/** @type {string} */ id, /** @type {string} */ to) =>
    L.db.query("update public.subject_enrollments set valid_to = $2 where id = $1 and valid_to is null", [id, to]);
  /** @type {Map<string, string>} group → the day it closed, as the package gives it */
  const closesOn = new Map((L.records.groups ?? []).filter((g) => g.closed_on).map((g) => [g.id, g.closed_on]));
  /** A choice of a group that begins after the group closed: it never held. @param {any} r */
  const afterItsGroup = (r) => !!r.group && !!closesOn.get(r.group) && r.from > /** @type {string} */ (closesOn.get(r.group));
  /** @param {any} r */
  const writeChoice = async (r) => {
    // The group's closing would take it out again (#1021), so it is named and left out instead of loaded.
    if (afterItsGroup(r)) throw new LoadProblem(`it begins after its group closed on ${closesOn.get(r.group)}`);
    return one(
      L,
      `insert into public.subject_enrollments (school_id, student_id, session_id, subject_id, teaching_group_id, source, status, valid_from)
       values ($1, $2, $3, $4, $5, 'chosen', $6, $7) returning id`,
      [
        S,
        L.need("children", r.child, "child"),
        L.need("sessions", r.session, "session"),
        L.need("subjects", r.subject, "subject"),
        r.group ? L.need("groups", r.group, "group") : null,
        r.exempt ? "exempt" : "active",
        r.from,
      ],
    );
  };
  // Exemptions whose places an earlier run loaded begin, and end, before
  // those places end: first the ends of those already in, so a later
  // exemption from the same subject does not meet an open one, then the new ones.
  await catchUp(
    L,
    "subject_choices",
    (r) => r.exempt && endsInLoadedPlace(r),
    "update public.subject_enrollments set valid_to = $2 where id = $1 and valid_to is null",
    (r) => [r.to],
  );
  const inLoadedPlaces = (L.records.places ?? []).filter((p) => L.ref("places", p.id)).flatMap(startingIn);
  await loadKind(L, "subject_choices", inLoadedPlaces, {
    write: async (r) => {
      const { id } = await writeChoice(r);
      if (endsInLoadedPlace(r)) await endChoice(id, r.to);
      return { id };
    },
  });
  const choicesBefore = new Set(L.idsOf("subject_choices").keys());

  // A child's places in order: each starts open, as on the screens, so the
  // child's whole-Section subjects follow it (sync_student_subjects), and is
  // then ended as end_enrollment ends it, unless its end is after the loading day.
  // Places an earlier run loaded as current end first, so a later place of
  // the same child does not meet an open one.
  await catchUp(
    L,
    "places",
    (r) => r.to && r.to <= U,
    "update public.enrollments set valid_to = $2, status = $3 where id = $1 and valid_to is null",
    (r) => [r.to, r.ended_as],
  );
  const places = [...(L.records.places ?? [])].sort((a, b) =>
    a.child === b.child ? (a.from < b.from ? -1 : a.from > b.from ? 1 : 0) : a.child < b.child ? -1 : 1,
  );
  await loadKind(L, "places", places, {
    waits: (r) => r.from > U || L.childWaits(r.child),
    write: async (r) => {
      const section = L.need("sections", r.section, "section");
      const { id } = await one(
        L,
        // A child the caller knows (`known`) may have a last day already, even one still ahead: a place is open only
        // while the admission is, so theirs goes in with its end.
        `insert into public.enrollments (school_id, student_id, admission_id, section_id, session_id, valid_from, roll_no, valid_to, status)
         select $1, $2, a.id, s.id, s.session_id, $5, $6, e.valid_to, case when e.valid_to is null then 'active' else $8 end
           from public.sections s, public.student_admissions a, lateral (select case when a.left_on is not null then $7::date end as valid_to) e
          where s.id = $4 and a.id = $3 returning id`,
        [S, L.need("children", r.child, "child"), L.need("admissions", r.child, "child"), section, r.from, r.roll_no ?? null, r.to ?? null, r.ended_as ?? null],
      );
      // Rahat gives a Section's subjects only to a place that is open (sync_student_subjects), so one that goes in with
      // its end gets them here, up to that end: what a child already in the Section has once their last day is recorded.
      await L.db.query(
        `insert into public.subject_enrollments (school_id, student_id, session_id, subject_id, teaching_group_id, source, status, valid_from, valid_to)
         select e.school_id, e.student_id, e.session_id, g.subject_id, g.id, 'section_default', 'active', e.valid_from, e.valid_to
           from public.enrollments e
           join public.teaching_group_sections gs on gs.section_id = e.section_id
           join public.teaching_groups g on g.id = gs.teaching_group_id
          where e.id = $1 and e.valid_to is not null and g.kind = 'whole_section' and g.closed_on is null`,
        [id],
      );
      // The exemptions that begin in it and those that end in it, in the
      // order of their days, each under a savepoint of its own: one a rule
      // refuses is tried again, and named, with the other subject choices.
      /** @type {Array<[string, string, string]>} */
      const also = [];
      /** @type {Map<string, string>} */
      const begun = new Map();
      const steps = [
        ...startingIn(r)
          .filter((x) => !L.ref("subject_choices", x.id))
          .map((x) => ({ on: x.from, ends: false, x })),
        ...(exemptionsOf.get(r.child) ?? []).filter((x) => endsIn(x, r)).map((x) => ({ on: x.to, ends: true, x })),
      ].sort((a, b) => (a.on < b.on ? -1 : a.on > b.on ? 1 : Number(a.ends) - Number(b.ends)));
      for (const { ends, x } of steps) {
        const exemption = begun.get(x.id) ?? L.ref("subject_choices", x.id);
        if (ends && !exemption) continue;
        await L.db.query("savepoint exemption");
        try {
          if (ends && exemption) await endChoice(exemption, x.to);
          else {
            const { id } = await writeChoice(x);
            begun.set(x.id, id);
            also.push(["subject_choices", x.id, id]);
          }
          await L.db.query("release savepoint exemption");
        } catch (e) {
          if (!isProblem(e)) throw e;
          await L.db.query("rollback to savepoint exemption");
        }
      }
      if (r.to && r.to <= U) {
        await L.db.query("update public.enrollments set valid_to = $2, status = $3 where id = $1", [id, r.to, r.ended_as]);
      }
      return { id, also };
    },
  });
  const inNewPlaces = new Set(
    places
      .flatMap(startingIn)
      .map((x) => x.id)
      .filter((x) => !choicesBefore.has(x) && L.ref("subject_choices", x)),
  );

  // A child who left by the loading day holds no group after their last day
  // (#981): a choice of a group whose own end is later ends on that day.
  const leftBy = new Map(
    (L.records.children ?? []).filter((c) => c.left_on && c.left_on <= U).map((c) => [c.id, c.left_on]),
  );
  const choiceEnds = (/** @type {any} */ r) => {
    const left = r.group && !r.exempt ? leftBy.get(r.child) : undefined;
    return left && r.from <= left && left < r.to ? left : r.to;
  };

  // Choices an earlier run loaded end on their own day first: closing an
  // admission, next, ends what the child still holds on their last day (#981),
  // and a membership is ended once.
  await catchUp(
    L,
    "subject_choices",
    (r) => r.to && r.to <= U,
    "update public.subject_enrollments set valid_to = $2 where id = $1 and valid_to is null",
    (r) => [choiceEnds(r)],
  );

  // Children who left by the loading day: their admission closes, as
  // withdraw_student closes it, once their places are in and ended. One with
  // a place left out stays open: a place goes only into an open admission,
  // so a later run can still bring it in.
  const leaving = (L.records.children ?? [])
    .filter(
      (r) =>
        r.left_on &&
        r.left_on <= U &&
        L.ref("admissions", r.id) &&
        (placesOf.get(r.id) ?? []).every((p) => p.from > U || L.ref("places", p.id)),
    )
    .map((r) => ({ key: r.id, r }));
  await eachLoaded(L, "children", leaving, async (r) => {
    await L.db.query(
      "update public.student_admissions set left_on = $2, leaving_reason = $3 where id = $1 and left_on is null",
      [L.ref("admissions", r.id), r.left_on, r.leaving_reason],
    );
  });

  // The rest: choices, and any exemption that has not gone in with its place.
  const handled = new Set(inLoadedPlaces.map((x) => x.id));
  const rest = (L.records.subject_choices ?? []).filter((r) => !handled.has(r.id) && !inNewPlaces.has(r.id));
  await loadKind(L, "subject_choices", rest, {
    waits: (r) => r.from > U || L.childWaits(r.child),
    write: async (r) => {
      const { id } = await writeChoice(r);
      if (r.to && r.to <= U) await L.db.query("update public.subject_enrollments set valid_to = $2 where id = $1", [id, choiceEnds(r)]);
      return { id };
    },
  });
  L.tally("subject_choices").loaded += inNewPlaces.size;

  // A child who has left holds no group they were ticked into after their
  // last day (#981). Closing the admission ended those already in; one
  // brought in after it, just above or by a later run, is ended here by the
  // same rule. Ending it again changes nothing. Only while the leaving the
  // package holds is still the child's last word: one admitted again on the
  // screens since keeps what they were ticked into, as in the migration's
  // own catch-up (20261124003000).
  const left = (L.records.children ?? [])
    .filter((r) => r.left_on && r.left_on <= U && L.ref("admissions", r.id))
    .map((r) => ({ key: r.id, r }));
  await eachLoaded(L, "children", left, async (r) => {
    await L.db.query(
      `select public.left_child_leaves_groups(a.school_id, a.student_id, a.left_on)
         from public.student_admissions a
        where a.id = $1 and a.left_on is not null and a.entered_in_error_at is null
          and not exists (
            select 1 from public.student_admissions o
             where o.student_id = a.student_id and o.school_id = a.school_id and o.id <> a.id
               and (o.left_on is null or o.admitted_on > a.admitted_on)
          )`,
      [L.ref("admissions", r.id)],
    );
  });

  // Groups close once their teachers and children are in: a closed group
  // takes no new teacher or child, so one stays open while a teacher, a
  // child's choice of it, or a place in a whole-Section group's Section is
  // left out, for a later run to bring in.
  // By then the places and leavings above have written each child's end, some
  // after the closing day: written straight into the database, the closing
  // brings those back to its own day, and takes out a membership that began
  // after it (teaching_groups_closed_ends_memberships(), 20261127120000, #1021),
  // as it takes off a teacher who began after it (20261216160000, #1065).
  /** @type {Map<string, Array<[string, string]>>} group → the records that join it */
  const joining = new Map();
  const joins = (/** @type {string} */ group, /** @type {string} */ kind, /** @type {string} */ id) => {
    const list = joining.get(group) ?? [];
    list.push([kind, id]);
    joining.set(group, list);
  };
  // A teacher who begins after the group closed is left out too (loadShape), so the closing does not wait for them.
  for (const t of L.records.teaching ?? []) if (!afterItsGroup(t)) joins(t.group, "teaching", t.id);
  for (const c of L.records.subject_choices ?? []) {
    // One that begins after its group closed is left out (writeChoice), so the closing does not wait for it.
    if (c.group && c.from <= U && !L.childWaits(c.child) && !afterItsGroup(c)) joins(c.group, "subject_choices", c.id);
  }
  /** @type {Map<string, string[]>} Section → its whole-Section groups */
  const wholeSection = new Map();
  for (const g of L.records.groups ?? []) {
    if (g.kind !== "whole_section") continue;
    for (const sec of g.sections ?? []) wholeSection.set(sec, [...(wholeSection.get(sec) ?? []), g.id]);
  }
  for (const p of L.records.places ?? []) {
    if (p.from <= U && !L.childWaits(p.child)) for (const g of wholeSection.get(p.section) ?? []) joins(g, "places", p.id);
  }
  const closing = (L.records.groups ?? [])
    .filter(
      (r) =>
        r.closed_on &&
        r.closed_on <= U &&
        L.ref("groups", r.id) &&
        (joining.get(r.id) ?? []).every(([kind, id]) => L.ref(kind, id)),
    )
    .map((r) => ({ key: r.id, r }));
  await eachLoaded(L, "groups", closing, async (r) => {
    await L.db.query("update public.teaching_groups set closed_on = $2 where id = $1 and closed_on is null", [
      L.ref("groups", r.id),
      r.closed_on,
    ]);
  });

  // A family comes in with its first child who does.
  const linked = new Set((L.records.guardian_links ?? []).filter((l) => !L.childWaits(l.child)).map((l) => l.guardian));
  await loadKind(L, "guardians", L.records.guardians ?? [], {
    waits: (r) => !linked.has(r.id),
    write: async (r) =>
      one(L, "insert into public.guardians (school_id, full_name, phone, email) values ($1, $2, $3, $4) returning id", [
        S,
        r.full_name,
        r.phone ?? null,
        r.email ?? null,
      ]),
  });

  await loadKind(L, "guardian_links", L.records.guardian_links ?? [], {
    waits: (r) => L.childWaits(r.child),
    write: async (r) =>
      one(
        L,
        `insert into public.student_guardians (school_id, student_id, guardian_id, relation, is_primary_contact)
         values ($1, $2, $3, $4, $5) returning id`,
        [S, L.need("children", r.child, "child"), L.need("guardians", r.guardian, "guardian"), r.relation ?? null, r.primary_contact === true],
      ),
  });
}

// ── the calendar ─────────────────────────────────────────────────────────────

/** @param {Load} L */
async function loadCalendar(L) {
  const S = L.schoolId;
  await loadKind(L, "calendar_weeks", L.records.calendar_weeks ?? [], {
    write: async (r) =>
      one(
        L,
        "insert into public.calendar_weeks (school_id, session_id, class_level_id, saturdays) values ($1, $2, $3, $4) returning id",
        [S, L.need("sessions", r.session, "session"), r.class ? L.need("classes", r.class, "class") : null, r.saturdays],
      ),
  });

  // In the order they were written down, so a change follows the day it
  // replaces; a change written after the loading day waits.
  const days = [...(L.records.calendar_days ?? [])].sort((a, b) => {
    const x = a.recorded_at ? Date.parse(a.recorded_at) : 0;
    const y = b.recorded_at ? Date.parse(b.recorded_at) : 0;
    return x - y;
  });
  await loadKind(L, "calendar_days", days, {
    waits: (r) => L.after(r.recorded_at),
    write: async (r) => {
      const classes = L.needAll("classes", r.classes, "class");
      const replaces = r.replaces ? L.need("calendar_days", r.replaces, "replaces") : null;
      const { id } = await one(
        L,
        `insert into public.calendar_days
           (school_id, session_id, kind, name, starts_on, ends_on, whole_school, marks_due_on, replaces_id, created_at, removed_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, coalesce($10::timestamptz, now()), $11) returning id`,
        [
          S,
          L.need("sessions", r.session, "session"),
          r.kind,
          r.name,
          r.starts_on,
          r.ends_on,
          classes.length === 0,
          r.marks_due_on ?? null,
          replaces,
          r.recorded_at ?? null,
          r.removed_at && !L.after(r.removed_at) ? r.removed_at : null,
        ],
      );
      for (const c of classes) {
        await L.db.query("insert into public.calendar_day_classes (day_id, school_id, class_level_id) values ($1, $2, $3)", [id, S, c]);
      }
      // A day that replaces another takes it off the calendar, as the screens do.
      if (replaces) {
        await L.db.query(
          "update public.calendar_days set removed_at = coalesce($2::timestamptz, now()) where id = $1 and removed_at is null",
          [replaces, r.recorded_at ?? null],
        );
      }
      return { id };
    },
  });
  await catchUp(
    L,
    "calendar_days",
    (r) => r.removed_at && !L.after(r.removed_at),
    "update public.calendar_days set removed_at = $2 where id = $1 and removed_at is null",
    (r) => [r.removed_at],
  );
}

// ── the register ─────────────────────────────────────────────────────────────

const ATTENDANCE_SQL = `
  insert into public.attendance (school_id, student_id, section_id, session_id, day, status, notes, marked_by, marked_at)
  select $1, x.student_id, x.section_id, x.session_id, x.day, x.status, x.notes, x.marked_by, x.marked_at
    from unnest($2::uuid[], $3::uuid[], $4::uuid[], $5::date[], $6::text[], $7::text[], $8::uuid[], $9::timestamptz[])
      as x(student_id, section_id, session_id, day, status, notes, marked_by, marked_at)
  on conflict (student_id, day, slot) do nothing`;

const MARKS_SQL = `
  insert into public.marks (school_id, assessment_id, student_id, obtained_marks, status, notes, created_at, mark_changed_at)
  select $1, x.assessment_id, x.student_id, x.obtained_marks, x.status, x.notes, x.at, x.at
    from unnest($2::uuid[], $3::uuid[], $4::numeric[], $5::text[], $6::text[], $7::timestamptz[])
      as x(assessment_id, student_id, obtained_marks, status, notes, at)
  on conflict (assessment_id, student_id) do nothing`;

/**
 * Write a batch of register lines or marks in one statement; if a row is
 * refused, write the batch again one row at a time to find it.
 * @param {Load} L @param {string} kind @param {string} sql
 * @param {Array<{ key: string, row: unknown[], test?: string }>} batch
 * @param {(b: { key: string, row: unknown[], test?: string }) => void} [refused]  told of each row left out
 */
async function writeBatch(L, kind, sql, batch, refused) {
  if (batch.length === 0) return;
  const t = L.tally(kind);
  const columns = (/** @type {Array<{ row: unknown[] }>} */ rows) => rows[0].row.map((_, i) => rows.map((b) => b.row[i]));
  await L.begin();
  try {
    const res = await L.db.query(sql, [L.schoolId, ...columns(batch)]);
    await L.commit();
    t.loaded += res.rowCount ?? 0;
    t.there += batch.length - (res.rowCount ?? 0);
    return;
  } catch (e) {
    await L.rollback().catch(() => {});
    if (!isDbError(e)) throw e;
  }
  await L.begin();
  try {
    for (const b of batch) {
      await L.db.query("savepoint one");
      try {
        const res = await L.db.query(sql, [L.schoolId, ...columns([b])]);
        await L.db.query("release savepoint one");
        if (res.rowCount) t.loaded += 1;
        else t.there += 1;
      } catch (err) {
        if (!isDbError(err)) throw err;
        await L.db.query("rollback to savepoint one");
        L.leaveOut(kind, b.key, err);
        refused?.(b);
      }
    }
    await L.commit();
  } catch (e) {
    await L.rollback().catch(() => {});
    throw e;
  }
}

/** @param {Load} L */
async function loadAttendance(L) {
  const kind = "attendance";
  if (!(kind in L.files)) return;
  const t = L.tally(kind);
  // Each child's places as Rahat now holds them: the register line goes to
  // the Section the child was in that day.
  /** @type {Map<string, Array<{ from: string, to: string | null, section: string, session: string }>>} */
  const places = new Map();
  const { rows } = await L.db.query(
    "select student_id, section_id, session_id, valid_from::text as f, valid_to::text as t from public.enrollments where school_id = $1",
    [L.schoolId],
  );
  for (const p of rows) {
    const list = places.get(p.student_id) ?? [];
    list.push({ from: p.f, to: p.t, section: p.section_id, session: p.session_id });
    places.set(p.student_id, list);
  }
  /** @type {Array<{ key: string, row: unknown[] }>} */
  let batch = [];
  for await (const { record: r } of readRecords(L.dir, kind)) {
    const key = `${r.child} ${r.day}`;
    if (r.day > L.upTo || L.childWaits(r.child)) {
      t.waiting += 1;
      continue;
    }
    const student = L.ref("children", r.child);
    if (!student) {
      L.leaveOut(kind, key, new LoadProblem(`child ${r.child} was not loaded`));
      continue;
    }
    const place = (places.get(student) ?? []).find((p) => p.from <= r.day && (p.to === null || r.day <= p.to));
    if (!place) {
      L.leaveOut(kind, key, new LoadProblem("the child had no place in a Section that day"));
      continue;
    }
    // Who marked it is kept, or the line waits for the run that has them:
    // a register line is never written twice.
    const marker = r.marked_by ? L.ref("staff", r.marked_by) : null;
    if (r.marked_by && !marker) {
      L.leaveOut(kind, key, new LoadProblem(`${r.marked_by}, who marked it, was not loaded`));
      continue;
    }
    batch.push({
      key,
      row: [student, place.section, place.session, r.day, r.status, r.note ?? null, marker, r.marked_at ?? null],
    });
    if (batch.length >= BATCH) {
      await writeBatch(L, kind, ATTENDANCE_SQL, batch);
      batch = [];
    }
  }
  await writeBatch(L, kind, ATTENDANCE_SQL, batch);
}

// ── tests, marks and their releases ─────────────────────────────────────────

/** When a mark was given, if the package does not say: when its test was published, or the evening of the test. @param {any} test */
function markMoment(test) {
  return test.published_at ?? `${test.held_on}T18:00:00+05:30`;
}

/** @param {Load} L */
async function loadTests(L) {
  const S = L.schoolId;
  const U = L.upTo;
  const tests = L.records.tests ?? [];
  const testById = new Map(tests.map((t) => [t.id, t]));
  const groupById = new Map((L.records.groups ?? []).map((g) => [g.id, g]));
  const terms = new Map(
    (await L.db.query("select id, session_id, name from public.session_terms where school_id = $1", [S])).rows.map((t) => [
      `${t.session_id}\u0001${t.name}`,
      t.id,
    ]),
  );

  // Every test starts unpublished, as on the screens; it is published once
  // its marks are in.
  await loadKind(L, "tests", tests, {
    waits: (r) => r.held_on > U,
    write: async (r) => {
      const group = L.need("groups", r.group, "group");
      const session = L.need("sessions", groupById.get(r.group)?.session, "the group's session");
      let term = null;
      if (r.term) {
        term = terms.get(`${session}\u0001${r.term}`);
        if (!term) throw new LoadProblem(`the group's session has no term ${r.term}`);
      }
      return one(
        L,
        `insert into public.assessments
           (school_id, teaching_group_id, session_id, term_id, name, component, max_marks, conducted_on, marks_due_on)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning id`,
        [S, group, session, term, r.name, r.part ?? null, r.max_marks, r.held_on, r.marks_due_on ?? null],
      );
    },
  });

  // A test with a mark left out stays unpublished, so the mark can still be
  // given once the package is put right: a published test takes no new mark
  // (marks_published_guard). Its publishing waits for the run that loads it.
  /** @type {Set<string>} */
  const markLeftOut = new Set();
  if ("marks" in L.files) {
    const kind = "marks";
    const t = L.tally(kind);
    // Marks already in Rahat are skipped before writing: a published test
    // refuses even a mark that is already there (marks_published_guard).
    const have = new Set(
      (await L.db.query("select assessment_id || ' ' || student_id as k from public.marks where school_id = $1", [S])).rows.map(
        (m) => m.k,
      ),
    );
    /** @type {Array<{ key: string, row: unknown[], test: string }>} */
    let batch = [];
    const refused = (/** @type {{ test?: string }} */ b) => markLeftOut.add(/** @type {string} */ (b.test));
    for await (const { record: r } of readRecords(L.dir, kind)) {
      const key = `${r.test} ${r.child}`;
      const test = testById.get(r.test);
      if (test.held_on > U || L.childWaits(r.child) || L.after(r.given_at ?? markMoment(test))) {
        t.waiting += 1;
        continue;
      }
      const assessment = L.ref("tests", r.test);
      const student = L.ref("children", r.child);
      if (!assessment || !student) {
        L.leaveOut(kind, key, new LoadProblem(!assessment ? `test ${r.test} was not loaded` : `child ${r.child} was not loaded`));
        markLeftOut.add(r.test);
        continue;
      }
      if (have.has(`${assessment} ${student}`)) {
        t.there += 1;
        continue;
      }
      batch.push({
        key,
        row: [assessment, student, r.absent ? null : (r.marks ?? null), r.absent ? "absent" : "submitted", r.note ?? null, r.given_at ?? markMoment(test)],
        test: r.test,
      });
      if (batch.length >= BATCH) {
        await writeBatch(L, kind, MARKS_SQL, batch, refused);
        batch = [];
      }
    }
    await writeBatch(L, kind, MARKS_SQL, batch, refused);
  }

  // Each test's publishing, sharing and corrections, in the order they
  // happened, each dated by its own moment. A test is noted as done once
  // nothing about it is left after the loading day; until then each run
  // carries it on from where Rahat has it.
  /** @type {Map<string, any[]>} */
  const corrections = new Map();
  for await (const { record: c } of readRecords(L.dir, "mark_corrections")) {
    const list = corrections.get(c.test) ?? [];
    list.push(c);
    corrections.set(c.test, list);
  }
  const correctionKey = (/** @type {any} */ c) => `${c.test}\u0001${c.child}\u0001${c.at}`;
  const correctedBefore = new Set(L.idsOf("mark_corrections").keys());
  await loadKind(
    L,
    "releases",
    tests.filter((r) => L.ref("tests", r.id)),
    {
      waits: (r) => markLeftOut.has(r.id),
      write: async (r) => {
        const id = /** @type {string} */ (L.ref("tests", r.id));
        const now = (await one(L, "select published_at is not null as published, shared_with_parents_at is not null as shared from public.assessments where id = $1", [id]));
        let published = now.published;
        let shared = now.shared;
        let done = true;
        const due = (/** @type {string} */ at) => (L.after(at) ? ((done = false), false) : true);
        /** @type {Array<{ at: string, order: number, c: any }>} */
        const steps = [];
        if (r.published_at && due(r.published_at)) {
          if (!published) steps.push({ at: r.published_at, order: 0, c: null });
          if (r.shared_at && due(r.shared_at) && !shared) steps.push({ at: r.shared_at, order: 1, c: null });
        }
        for (const c of corrections.get(r.id) ?? []) {
          if (!L.ref("mark_corrections", correctionKey(c)) && due(c.at)) steps.push({ at: c.at, order: 2, c });
        }
        steps.sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || a.order - b.order);
        const by = { published: L.ref("staff", r.published_by), shared: L.ref("staff", r.shared_by) };
        // Who published and shared it is kept, or the steps wait for the run
        // that has them: a release, once written, is never written again.
        const sharing = steps.some((x) => x.order === 1) || (shared && steps.some((x) => x.order === 2));
        if (steps.length > 0 && r.published_by && !by.published) {
          throw new LoadProblem(`${r.published_by}, who published it, was not loaded`);
        }
        if (sharing && r.shared_by && !by.shared) throw new LoadProblem(`${r.shared_by}, who shared it, was not loaded`);
        /** @type {Array<[string, string, string]>} */
        const also = [];
        for (const step of steps) {
          await L.setMoment(step.at);
          if (step.order === 0) {
            await L.db.query("update public.assessments set published_at = $2, published_by = $3 where id = $1", [id, step.at, by.published]);
            published = true;
          } else if (step.order === 1) {
            await L.db.query("update public.assessments set shared_with_parents_at = $2, shared_by = $3 where id = $1", [id, step.at, by.shared]);
            shared = true;
          } else {
            // As the teacher corrects a shared mark: unpublish, correct,
            // publish and share again.
            const c = step.c;
            if (published) await L.db.query("update public.assessments set published_at = null where id = $1", [id]);
            const res = await L.db.query(
              `update public.marks set obtained_marks = $3, status = $4, mark_changed_at = $5
                where assessment_id = $1 and student_id = $2 returning id`,
              [id, L.need("children", c.child, "child"), c.absent ? null : (c.marks ?? null), c.absent ? "absent" : "submitted", c.at],
            );
            if (!res.rows[0]) throw new LoadProblem(`the mark of ${c.child} corrected at ${c.at} was never given`);
            also.push(["mark_corrections", correctionKey(c), res.rows[0].id]);
            if (published) {
              await L.db.query(
                `update public.assessments
                    set published_at = $2, published_by = $3,
                        shared_with_parents_at = case when $5 then $2::timestamptz end, shared_by = case when $5 then $4::uuid end
                  where id = $1`,
                [id, c.at, by.published, by.shared, shared],
              );
            }
          }
        }
        return { id: done ? id : null, also };
      },
    },
  );
  const ct = L.tally("mark_corrections");
  for (const list of corrections.values()) {
    for (const c of list) {
      if (L.after(c.at)) ct.waiting += 1;
      else if (correctedBefore.has(correctionKey(c))) ct.there += 1;
      else if (L.ref("mark_corrections", correctionKey(c))) ct.loaded += 1;
    }
  }
}

// ── remarks and notices ──────────────────────────────────────────────────────

/** @param {Load} L */
async function loadWords(L) {
  const S = L.schoolId;
  await loadKind(L, "remarks", L.records.remarks ?? [], {
    waits: (r) => L.after(r.written_at) || L.childWaits(r.child),
    write: async (r) =>
      one(
        L,
        `insert into public.remarks
           (school_id, student_id, writer_staff_id, writer_name, request_key, subject_id, body, written_at, shared_at)
         select $1, $2, st.id, coalesce(st.full_name, 'Staff'), gen_random_uuid(), $4, $5, $6, $7
           from public.staff st where st.id = $3
         returning id`,
        [
          S,
          L.need("children", r.child, "child"),
          L.need("staff", r.writer, "writer"),
          r.subject ? L.need("subjects", r.subject, "subject") : null,
          r.body,
          r.written_at,
          r.shared_at && !L.after(r.shared_at) ? r.shared_at : null,
        ],
      ),
  });
  await catchUp(
    L,
    "remarks",
    (r) => r.shared_at && !L.after(r.shared_at),
    "update public.remarks set shared_at = $2 where id = $1 and shared_at is null",
    (r) => [r.shared_at],
  );

  // A notice as send_notice() writes it, with the people it reached on the
  // day it was sent, at the level "For your information".
  await loadKind(L, "notices", L.records.notices ?? [], {
    waits: (r) => L.after(r.sent_at),
    write: async (r) => {
      const sender = L.need("staff", r.sender, "sender");
      const toStaff = r.audience === "staff";
      // Everyone it reached must be in, or the notice waits for the run that
      // has them: once written, a notice's audience never grows.
      const missing = r.recipients.filter((/** @type {string} */ x) => !L.ref(toStaff ? "staff" : "children", x));
      if (missing.length > 0) {
        const some = missing.slice(0, 3).join(", ") + (missing.length > 3 ? ", …" : "");
        throw new LoadProblem(`${missing.length} of the people it reached ${missing.length === 1 ? "was" : "were"} not loaded (${some})`);
      }
      const reached = /** @type {string[]} */ (
        r.recipients.map((/** @type {string} */ x) => L.ref(toStaff ? "staff" : "children", x)).filter((x) => x !== sender)
      );
      if (reached.length === 0) throw new LoadProblem("it reached nobody but its sender");
      const classes = L.needAll("classes", r.classes, "class");
      const section = r.section ? L.need("sections", r.section, "section") : null;
      const child = r.child ? L.need("children", r.child, "child") : null;
      const { label } = await one(
        L,
        `select case $1
           when 'school' then 'Parents of the whole school'
           when 'staff' then 'All staff'
           when 'classes' then 'Parents of ' || (select string_agg(c.name, ', ' order by c.sort_order, c.name) from public.class_levels c where c.id = any($2::uuid[]))
           when 'section' then 'Parents of ' || (select public.section_label(c.name, c.short_name, s.name) from public.sections s join public.class_levels c on c.id = s.class_level_id where s.id = $3)
           when 'child' then (select full_name || '''s parents' from public.students where id = $4)
         end as label`,
        [r.audience, classes, section, child],
      );
      if (!label) throw new LoadProblem("its audience could not be named");
      // A family is on Rahat when a parent with a sign-in has confirmed the
      // link (notice_people); staff always are.
      const onRahat = toStaff
        ? reached.map(() => true)
        : (
            await L.db.query(
              `select exists (
                        select 1 from public.student_guardians sg
                          join public.guardians g on g.id = sg.guardian_id and g.school_id = sg.school_id
                         where sg.school_id = $1 and sg.student_id = x.id and g.user_id is not null
                           and sg.confirmed_at is not null and sg.confirmed_by = g.user_id
                           and not (sg.denied_at is not null and sg.denied_by = g.user_id)
                      ) as on_rahat
                 from unnest($2::uuid[]) with ordinality as x(id, n)
                order by x.n`,
              [S, reached],
            )
          ).rows.map((x) => x.on_rahat);
      const { id } = await one(
        L,
        `insert into public.notices
           (school_id, sender_staff_id, sender_name, request_key, audience, class_level_ids, section_id, student_id,
            audience_label, title, body, level, level_by, level_decided_at, sent_at, sent_on, recipient_count, no_sign_in_count)
         select $1, st.id, coalesce(st.full_name, 'Staff'), gen_random_uuid(), $3, $4, $5, $6,
                $7, $8, $9, 'information', 'sender', $10, $10, $11, $12, $13
           from public.staff st where st.id = $2
         returning id`,
        [
          S,
          sender,
          r.audience,
          classes.length ? classes : null,
          section,
          child,
          label,
          r.title,
          r.body ?? "",
          r.sent_at,
          indiaDay(r.sent_at),
          reached.length,
          onRahat.filter((x) => !x).length,
        ],
      );
      await L.db.query(
        `insert into public.notice_recipients (notice_id, school_id, student_id, staff_id, on_rahat)
         select $1, $2, case when $5 then null else x.id end, case when $5 then x.id end, x.on_rahat
           from unnest($3::uuid[], $4::boolean[]) as x(id, on_rahat)`,
        [id, S, reached, onRahat, toStaff],
      );
      return { id };
    },
  });
}

// ── the whole load ───────────────────────────────────────────────────────────

/**
 * Load a package into its school, which school:create made.
 * @param {import("pg").Client} db
 * @param {string} dir
 * @param {{ upTo: string }} options
 * @returns {Promise<Report>}
 */
// ── staff leave and substitutions ────────────────────────────────────────────

/**
 * Approved staff leave and the substitutions arranged for it, as the leave
 * page and the Substitution page write them (docs/leave.md, docs/timetable.md).
 * A leave is approved as decide_leave() approves it: the leave, then the
 * absence it makes, so its lessons come up for substitution. A leave applied
 * for after the loading day waits, and so does a substitution confirmed after
 * it, so each later loading day brings that day's leave and substitutions.
 * @param {Load} L
 */
async function loadLeave(L) {
  const S = L.schoolId;
  if (!("staff_leaves" in L.files) && !("substitutions" in L.files)) return;
  const types = new Map(
    (await L.db.query("select built_in_key, id from public.leave_types where school_id = $1 and built_in_key is not null", [S])).rows.map(
      (t) => [t.built_in_key, t.id],
    ),
  );
  // Rahat's starting list has no earned leave (seed_default_leave_types), so a
  // package that uses it gets it as the admin would add it in School set-up:
  // a kind of the school's own, "Earned leave", paid, 30 school days a year
  // (a Delhi school's usual), found by that name on a later loading day.
  if ((L.records.staff_leaves ?? []).some((r) => r.type === "earned") && !types.has("earned")) {
    const own = await L.db.query(
      "select id from public.leave_types where school_id = $1 and built_in_key is null and lower(name) = 'earned leave' and retired_at is null",
      [S],
    );
    const earned =
      own.rows[0] ??
      (
        await L.db.query(
          `insert into public.leave_types (school_id, name, paid, allowance, days, counts, sort_order)
           values ($1, 'Earned leave', true, 'year', 30, 'school_days', 25) returning id`,
          [S],
        )
      ).rows[0];
    types.set("earned", earned.id);
  }
  const admin = (await L.db.query("select id from public.staff where school_id = $1 and role = 'admin' order by created_at limit 1", [S]))
    .rows[0]?.id;
  await loadKind(L, "staff_leaves", L.records.staff_leaves ?? [], {
    // It loads approved, so it waits until it was approved, not only applied for.
    waits: (r) => L.after(r.applied_at) || L.after(r.decided_at),
    write: async (r) => {
      const type = types.get(r.type);
      if (!type) throw new LoadProblem(`the school has no ${r.type} leave`);
      const decider = r.decided_by_admin ? admin : L.need("staff", r.decided_by, "decided_by");
      if (!decider) throw new LoadProblem("the school has no admin to approve it");
      const staff = L.need("staff", r.staff, "staff");
      // decide_leave()'s refusals: another leave or an absence on those days.
      const clash = await L.db.query(
        `select exists (select 1 from public.staff_leaves where staff_id = $1 and state in ('applied', 'approved')
                          and starts_on <= $3 and ends_on >= $2) as leave,
                exists (select 1 from public.staff_absences where staff_id = $1 and withdrawn_at is null
                          and starts_on <= $3 and ends_on >= $2) as away`,
        [staff, r.starts_on, r.ends_on],
      );
      if (clash.rows[0].leave) throw new LoadProblem("they already have leave on some of those days");
      if (clash.rows[0].away) throw new LoadProblem("they are already marked away on some of those days");
      const leave = await one(
        L,
        `insert into public.staff_leaves
           (school_id, staff_id, leave_type_id, starts_on, ends_on, source, state, applied_by, applied_at,
            decided_by, decided_at, request_key)
         values ($1, $2, $3, $4, $5, 'applied', 'approved', $2, $6, $7, $8, gen_random_uuid())
         returning id, request_key`,
        [S, staff, type, r.starts_on, r.ends_on, r.applied_at, decider, r.decided_at],
      );
      // The absence it makes (leave_make_absence()), dated when it was approved.
      const absence = await one(
        L,
        `insert into public.staff_absences (school_id, staff_id, starts_on, ends_on, source, reported_by, request_key, created_at)
         values ($1, $2, $3, $4, 'leave', $5, $6, $7) returning id`,
        [S, staff, r.starts_on, r.ends_on, decider, leave.request_key, r.decided_at],
      );
      // As leave_make_absence() does, the substitutions she was to take on
      // those days, from the moment of approval on, are called off.
      await L.db.query(
        `update public.substitutions s
            set cancelled_at = $5, cancelled_by = $4, cancelled_why = 'substitute_away'
           from public.lessons l
           join public.timetable_periods tp on tp.id = l.period_id
          where l.id = s.lesson_id and s.school_id = $1 and s.staff_id = $2 and s.cancelled_at is null
            and s.on_date between $3::date and $6::date
            and s.on_date + tp.starts_at > ($5::timestamptz at time zone 'Asia/Kolkata')`,
        [S, staff, r.starts_on, decider, r.decided_at, r.ends_on],
      );
      await L.db.query("update public.staff_leaves set absence_id = $2 where id = $1", [leave.id, absence.id]);
      return { id: leave.id, also: [["absences", r.id, absence.id]] };
    },
  });
  await loadKind(L, "substitutions", L.records.substitutions ?? [], {
    waits: (r) => L.after(r.confirmed_at),
    write: async (r) => {
      const lesson = L.need("lessons", r.lesson, "lesson");
      const absence = L.need("absences", r.leave, "leave");
      const staff = L.need("staff", r.staff, "staff");
      // confirm_cover()'s refusals, which the database's table does not hold.
      // Whether the substitute was away, or busy with another substitution,
      // is asked as it stood when the substitution was confirmed: leave
      // approved later calls it off below, as approving does.
      const left = (L.records.staff ?? []).find((p) => p.id === r.staff)?.left_on ?? null;
      const why = (
        await L.db.query(
          `select case
             when not (l.weekday = extract(isodow from $2::date) and $2::date >= l.valid_from
                       and (l.valid_to is null or $2::date <= l.valid_to)
                       and (g.closed_on is null or $2::date < g.closed_on))
               then 'the lesson is not taught that day'
             when not (a.staff_id = l.staff_id and $2::date between a.starts_on and a.ends_on)
               then 'the lesson''s teacher is not away then on that leave'
             when $3 = l.staff_id then 'the substitute is the teacher who is away'
             when sub.role = 'admin' then 'the admin does not substitute'
             when coalesce(sub.left_on, $6::date) < $2::date then 'the substitute has left the school by then'
             when exists (select 1 from public.staff_absences x where x.staff_id = $3 and x.withdrawn_at is null
                            and x.created_at <= $5::timestamptz
                            and $2::date between x.starts_on and x.ends_on
                            and (x.period_ids is null or l.period_id = any (x.period_ids)))
               then 'the substitute is away then'
             when exists (select 1 from public.lessons o join public.teaching_groups og on og.id = o.teaching_group_id
                           where o.staff_id = $3 and o.period_id = l.period_id
                             and o.weekday = l.weekday and $2::date >= o.valid_from
                             and (o.valid_to is null or $2::date <= o.valid_to)
                             and (og.closed_on is null or $2::date < og.closed_on))
               or exists (select 1 from public.substitutions o join public.lessons ol on ol.id = o.lesson_id
                           where o.staff_id = $3 and o.on_date = $2::date and ol.period_id = l.period_id
                             and (o.cancelled_at is null or o.cancelled_at > $5::timestamptz))
               then 'the substitute teaches or substitutes in another class then'
           end as why
             from public.lessons l
             join public.teaching_groups g on g.id = l.teaching_group_id
             join public.staff_absences a on a.id = $4
             join public.staff sub on sub.id = $3
            where l.id = $1`,
          [lesson, r.on_date, staff, absence, r.confirmed_at, left],
        )
      ).rows[0]?.why;
      if (why) throw new LoadProblem(why);
      const made = await one(
        L,
        `insert into public.substitutions (school_id, lesson_id, on_date, absence_id, kind, staff_id, confirmed_by, confirmed_at)
         values ($1, $2, $3, $4, 'substitute', $5, $6, $7) returning id`,
        [S, lesson, r.on_date, absence, staff, L.need("staff", r.confirmed_by, "confirmed_by"), r.confirmed_at],
      );
      // The substitute's own leave, approved after this was confirmed and
      // before the lesson began, calls it off as approving it did
      // (leave_make_absence(), the same as for leave loaded on a later day).
      await L.db.query(
        `update public.substitutions s
            set cancelled_at = x.created_at, cancelled_by = x.reported_by, cancelled_why = 'substitute_away'
           from public.staff_absences x, public.lessons l, public.timetable_periods tp
          where s.id = $1 and l.id = s.lesson_id and tp.id = l.period_id
            and x.id = (select x2.id from public.staff_absences x2
                         where x2.staff_id = s.staff_id and x2.withdrawn_at is null and x2.source = 'leave'
                           and x2.created_at > s.confirmed_at
                           and s.on_date between x2.starts_on and x2.ends_on
                           and (x2.period_ids is null or l.period_id = any (x2.period_ids))
                         order by x2.created_at limit 1)
            and s.on_date + tp.starts_at > (x.created_at at time zone 'Asia/Kolkata')`,
        [made.id],
      );
      return made;
    },
  });
}

// ── departments and pay ──────────────────────────────────────────────────────

/**
 * Who works in which of Rahat's departments (Finance, Medical, the Library…),
 * written as the admin's School set-up › Departments writes a membership, and
 * a department switched on once somebody is in it on the loading day, as the
 * admin does (a department that is on always has somebody: migration
 * 20261120220000). A membership that begins after the loading day waits.
 * @param {Load} L
 */
async function loadDepartments(L) {
  const S = L.schoolId;
  if (!("department_members" in L.files)) return;
  const departments = new Map(
    (await L.db.query("select built_in_key, id from public.departments where school_id = $1 and built_in_key is not null", [S])).rows.map(
      (d) => [d.built_in_key, d.id],
    ),
  );
  // As a place does: a membership that ends after the loading day loads as
  // current, and a later loading day ends it (with its time as head).
  const ended = (r) => (r.to && r.to <= L.upTo ? r.to : null);
  const before = new Set(L.idsOf("department_members").keys());
  await catchUp(
    L,
    "department_members",
    (r) => ended(r) !== null,
    "update public.department_members set valid_to = $2, head_to = case when is_head then $2::date end where id = $1 and valid_to is null",
    (r) => [r.to],
  );
  await loadKind(L, "department_members", L.records.department_members ?? [], {
    waits: (r) => r.from > L.upTo,
    write: async (r) => {
      const department = departments.get(r.department);
      if (!department) throw new LoadProblem(`the school has no ${r.department} department`);
      const staff = L.need("staff", r.staff, "staff");
      // A clerk may already be in the Office: Rahat put clerks there by itself
      // until 20261222050000 (audit F-167). That place is the one the package names.
      if (r.department === "office") {
        const there = (
          await L.db.query(
            `select id from public.department_members where department_id = $1 and staff_id = $2
                and (valid_to is null or valid_to >= $3::date) limit 1`,
            [department, staff, r.from],
          )
        ).rows[0];
        if (there) return there;
      }
      return one(
        L,
        `insert into public.department_members (school_id, department_id, staff_id, valid_from, valid_to, is_head, head_from, head_to)
         values ($1, $2, $3, $4, $5, $6, case when $6 then $4::date end, case when $6 then $5::date end) returning id`,
        [S, department, staff, r.from, ended(r), r.head === true],
      );
    },
  });
  // A department is switched on as the Departments page switches it on, once
  // someone is in it, and off, with its work going to the Office, once nobody
  // is left in it, as an admin must switch it off before its last member goes.
  // Only a department one of the package's members belongs to: switched on
  // only when every member the package has there came in on this run (its
  // first members), so a department an admin has switched off stays off when
  // a later member joins it, and switched off only when it would stand empty.
  // One at a time, so a refusal names the department and the load goes on.
  const office = departments.get("office");
  const theirs = [...L.idsOf("department_members").entries()];
  const fresh = new Set(theirs.filter(([key]) => !before.has(key)).map(([, id]) => id));
  const touched = (
    await L.db.query(
      `select d.id, d.name, d.is_on, public.department_first_empty_day(d.id) is not null as empty,
              bool_and(m.id = any($2::uuid[])) as fresh
         from public.departments d join public.department_members m on m.department_id = d.id
        where m.id = any($1::uuid[]) and d.built_in_key is distinct from 'office'
        group by d.id order by d.name`,
      [theirs.map(([, id]) => id), [...fresh]],
    )
  ).rows;
  for (const d of touched) {
    const sql = !d.is_on && d.fresh && !d.empty
      ? "update public.departments set is_on = true, work_goes_to = null where id = $1"
      : d.is_on && d.empty
        ? "update public.departments set is_on = false, work_goes_to = $2 where id = $1"
        : null;
    if (!sql) continue;
    await L.begin();
    try {
      await L.db.query(sql, sql.includes("$2") ? [d.id, office] : [d.id]);
      await L.commit();
    } catch (e) {
      await L.rollback();
      L.problems.push({ kind: "department_members", key: d.name, problem: e instanceof Error ? e.message : String(e) });
    }
  }
}

/**
 * Each month's pay, written as Accounts' upload of the month's salary sheet
 * writes it (record_pay_sheet()): one save of the month, then each person's
 * payslip as version 1. The save keeps a file name and a fingerprint of the
 * month's rows, as an upload keeps its file's, never a file. A payslip whose
 * record moment is after the loading day waits, and joins its month's save
 * when it loads.
 * @param {Load} L
 */
async function loadPay(L) {
  const S = L.schoolId;
  if (!("payslips" in L.files)) return;
  const monthName = (m) => new Date(`${m}T00:00:00Z`).toLocaleString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
  await loadKind(L, "payslips", L.records.payslips ?? [], {
    waits: (r) => L.after(r.recorded_at),
    write: async (r) => {
      const staff = L.need("staff", r.staff, "staff");
      const recorder = L.need("staff", r.recorded_by, "recorded_by");
      // record_pay_sheet()'s refusals: someone on the staff that month, a pay
      // day no later than the record, one payslip a person a month.
      const why = (
        await L.db.query(
          `select case
             when not exists (select 1 from public.staff st where st.id = $1
                                and (st.joined_on is null or st.joined_on < ($2::date + interval '1 month')::date)
                                and (st.left_on is null or st.left_on >= $2::date))
               then 'they are not on the staff that month'
             when $3::date is not null and ($3::date < $2::date - 31 or $3::date > $2::date + 400)
               then 'the pay day is far from the month'
             when $3::date > ($4::timestamptz at time zone 'Asia/Kolkata')::date
               then 'the pay day is after the day it was recorded'
             when exists (select 1 from public.payslips p where p.staff_id = $1 and p.month = $2::date)
               then 'they already have a payslip for that month'
           end as why`,
          [staff, r.month, r.paid_on ?? null, r.recorded_at],
        )
      ).rows[0]?.why;
      if (why) throw new LoadProblem(why);
      const name = `Salaries ${monthName(r.month)}.xlsx`;
      // Found afresh each time, never kept between records: a record refused
      // after making its month's save takes that save back with it.
      let save = (
        await L.db.query(
          `select id from public.pay_batches where school_id = $1 and month = $2 and source = 'sheet' and file_name = $3
             and layout = '{"loaded": "school:import"}'::jsonb order by recorded_at limit 1`,
          [S, r.month, name],
        )
      ).rows[0]?.id;
      if (!save) {
        const rows = (L.records.payslips ?? []).filter((p) => p.month === r.month).map((p) => p.id).join("\n");
        save = (
          await one(
            L,
            `insert into public.pay_batches (school_id, month, source, file_name, file_sha256, layout, recorded_by, recorded_at, saved, unchanged)
             values ($1, $2, 'sheet', $3, $4, $5, $6, $7, 0, 1) returning id`,
            [S, r.month, name, createHash("sha256").update(rows).digest("hex"), { loaded: "school:import" }, recorder, r.recorded_at],
          )
        ).id;
      }
      const slip = await one(
        L,
        `insert into public.payslips (school_id, batch_id, staff_id, month, version, paid_on, net, gross, deductions, lines)
         values ($1, $2, $3, $4, 1, $5, $6, $7, $8, $9) returning id`,
        [S, save, staff, r.month, r.paid_on ?? null, r.net, r.gross ?? null, r.deductions ?? null, JSON.stringify(r.lines)],
      );
      // The save counts the payslips it holds, as record_pay_sheet() counts what it changed.
      await L.db.query(
        "update public.pay_batches set saved = (select count(*) from public.payslips where batch_id = $1), unchanged = 0 where id = $1",
        [save],
      );
      return slip;
    },
  });
}

/**
 * Load a package into its school.
 *
 * Applying a school's week-two plan (lib/adapting/apply-db.ts) loads the
 * school's own lists with it in the plan's one transaction: `inside` says
 * that one is open, so this opens and ends none of its own and nothing stays
 * unless the caller commits. `known` names records the school already has
 * from elsewhere, by package kind and id, as the Rahat rows they are: they
 * are pointed at, never written again and never noted as this package's.
 * `keepSession` leaves the session the school has made current as it is.
 *
 * @param {import("pg").Client} db
 * @param {string} dir
 * @param {{ upTo: string, inside?: boolean, keepSession?: boolean, known?: Record<string, ReadonlyMap<string, string>> }} options
 * @returns {Promise<Report>}
 */
export async function importPackage(db, dir, { upTo, inside = false, keepSession = false, known = {} }) {
  const { manifest, problems, more, records } = await checkPackage(dir);
  if (problems.length > 0) {
    const shown = problems.slice(0, 20).map((p) => `  ${p.kind} line ${p.line} (${p.key}): ${p.problem}`);
    throw new LoadRefusal(
      `the package has ${problems.length + more} problem(s); npm run school:check -- ${dir} lists them all:\n${shown.join("\n")}`,
    );
  }
  const school = await db.query("select id from public.schools where slug = $1", [manifest.school.slug]);
  if (!school.rows[0]) {
    throw new LoadRefusal(`there is no school at /${manifest.school.slug}: npm run school:create -- --package ${dir} first`);
  }
  const ready = await db.query("select to_regclass('public.import_records') is not null as ok");
  if (!ready.rows[0]?.ok) throw new LoadRefusal("this database has no import_records: bring its migrations up to date first");

  const L = new Load(db, school.rows[0].id, dir, manifest.source, upTo, records, manifest.files, inside, keepSession);
  const before = await db.query(
    "select kind, source_id, rahat_id from public.import_records where school_id = $1 and source = $2",
    [L.schoolId, L.source],
  );
  for (const k of before.rows) L.idsOf(k.kind).set(k.source_id, k.rahat_id);
  // The caller's word last: who an earlier run loaded may have been taken out since and entered again by hand.
  for (const [kind, ids] of Object.entries(known)) for (const [key, id] of ids) L.idsOf(kind).set(key, id);

  // A group this load closes on a past day takes out everyone it still held
  // then, ends already written included; the database does that only for a
  // closing made under this setting (20261127120000, #1021).
  await db.query("select set_config('rahat.loading', 'on', false)");
  try {
    await loadShape(L);
    await loadDepartments(L);
    await loadTimetable(L);
    await loadChildren(L);
    await loadCalendar(L);
    await loadAttendance(L);
    await loadTests(L);
    await loadWords(L);
    await loadLeave(L);
    await loadPay(L);
  } finally {
    await db.query("select set_config('rahat.loading', '', false)").catch(() => {});
  }

  /** @type {Record<string, Tally>} */
  const tallies = {};
  for (const kind of KINDS) {
    if (kind in manifest.files) tallies[kind] = L.tally(kind);
    // Tests whose publishing, sharing and corrections are all in.
    if (kind === "mark_corrections" && "tests" in manifest.files) tallies.releases = L.tally("releases");
  }
  return { tallies, problems: L.problems, more: L.more };
}

/** @param {Report} report @param {string} upTo */
export function describeReport(report, upTo) {
  const lines = [`Loaded up to ${upTo}.`, `  ${"".padEnd(18)} ${"loaded".padStart(10)} ${"already in".padStart(10)} ${"waiting".padStart(10)} ${"left out".padStart(10)}`];
  const n = (/** @type {number} */ x) => x.toLocaleString("en-IN").padStart(10);
  for (const [kind, t] of Object.entries(report.tallies)) {
    lines.push(`  ${kind.padEnd(18)} ${n(t.loaded)} ${n(t.there)} ${n(t.waiting)} ${n(t.leftOut)}`);
  }
  lines.push('"Waiting" is what happens after the loading day; a run with a later --up-to loads it.');
  const total = report.problems.length + report.more;
  if (total === 0) lines.push("Nothing was left out.");
  else {
    lines.push(`\n${total} record${total === 1 ? " was" : "s were"} left out:`);
    for (const p of report.problems) lines.push(`  ${p.kind} (${p.key}): ${p.problem}`);
    if (report.more > 0) lines.push(`  ... and ${report.more} more`);
  }
  return lines.join("\n");
}

async function main() {
  const { dir, upTo } = parseImportArgs(process.argv.slice(2));
  const db = await connectLocal(process.env.DATABASE_URL);
  try {
    console.log(`Database: ${describeUrl(/** @type {string} */ (process.env.DATABASE_URL))}`);
    const started = Date.now();
    const report = await importPackage(db, dir, { upTo });
    console.log(describeReport(report, upTo));
    console.log(`Took ${Math.round((Date.now() - started) / 1000)} s.`);
    return report.problems.length + report.more === 0;
  } finally {
    await db.end();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main()
    .then((clean) => process.exit(clean ? 0 : 1))
    .catch((e) => {
      console.error(e instanceof LoadRefusal || e instanceof PackageRefusal ? e.message : e);
      process.exit(1);
    });
}
