/**
 * The admin's School set-up for kinds of account and one person's abilities
 * (the Rahat bar, pull request 14, School set-up part 2; docs/staff-kinds.md,
 * parts 3 to 6): a read of the school's kinds, what each can do and who is on
 * it, and of one person's kind and abilities; and cards for the Staff page's
 * own steps: a kind added with its ticks, changed, put back to Rahat's
 * default, retired or used again; one person given an ability beyond their
 * kind, or one their kind gives taken away, from a day; and an ability ended.
 * A place in Finance, Medical or Transport gives its access as a kind would
 * (D5, migration 20261122070000), so the bar takes that away too and says so when
 * it reads a person (#967).
 *
 * "Let the Office kind see health information" proposes the card "Change the
 * kind of account Office", which changes nothing until the admin presses
 * Approve (lib/agent/changes/setup-kinds.ts and ./setup-kinds-run.ts there).
 * Adding a kind here takes the ticks the admin names: the Kinds screen's
 * suggestion, a model call of its own, is not made from the bar.
 *
 * What each person does (the subjects and Sections they teach, the Section
 * they are Class teacher of, their responsibilities) is not a step of its
 * own here: the add form's recordWhatTheyDo carries out the same checked
 * steps as change_teacher and change_class_teacher, which the bar proposes a
 * card each.
 *
 * School set-up is the admin's, as its pages are: anyone else is told so
 * plainly. Every read and every change runs under the admin's own sign-in.
 *
 * The reads are handed in, so the tests run without a database.
 */

import { z } from "zod";
import { formatDate } from "@/lib/dates";
import { withLastDays } from "@/lib/permissions/ability-read";
import { DEFAULT_KIND_KEYS, defaultKind, permission, type KindReach } from "@/lib/permissions/catalogue";
import {
  accessHasTick,
  departmentAccess,
  OFFICE_KEY,
  officeAdmitsWords,
  officeEndedWords,
  officeEndsWords,
  officeOutweighsWords,
  officeWorkByName,
  officeWorkEnded,
  officeInWords,
  placeGives,
  placeGivesOnOrAfter,
  type AccessPlace,
  type DepartmentAccessCode,
  takesOfficeWork,
  usesModuleWords,
} from "@/lib/school/departments";
import { isBusKind } from "@/lib/school/bus-kinds";
import { readData } from "@/lib/supabase/read-guard";
import {
  ABILITY_CODES,
  AbilityEnd,
  AbilityGive,
  abilityWhere,
  abilityWords,
  canWords,
  CHANGE_KIND_TOOL,
  END_ABILITY_TOOL,
  GIVE_ABILITY_TOOL,
  inOrder,
  KIND_CODES,
  KIND_IN_USE_TOOL,
  KindChange,
  KindInUse,
  KindMake,
  MAKE_KIND_TOOL,
  REACH_WORDS,
  RESET_KIND_TOOL,
  KindReset,
  sentenceOf,
  SETUP_KIND_TITLES,
  ticksFor,
} from "../changes/setup-kinds";
import { andWords } from "../changes/setup-teaching";
import { findSection, type StaffToolContext } from "./context";
import { classNamed } from "./office";
import { card, not, notTheAdmin, REAL_SETUP_READS, sessionNamed, squash, type SetupClass, type SetupReads } from "./setup";
import { personNamed, REAL_SETUP_TEACHING_READS, type SetupTeachingReads, type TeachSection } from "./setup-teaching";
import type { AnyRahatTool, RahatTool, ToolOutcome } from "./shape";

export type KindRow = { id: string; name: string; description: string; codes: string[]; reach: KindReach; builtInKey: string | null; noSignIn: boolean; retired: boolean };
export type KindPerson = { id: string; name: string; kindId: string | null; signsIn: boolean; left: boolean };
export type PersonAbility = {
  id: string;
  staffId: string;
  code: string;
  given: boolean;
  scope: "school" | "classes" | "section";
  classIds: string[] | null;
  sectionId: string | null;
  from: string;
  to: string | null;
  /** The session of its Section, when that is not the school's current one. */
  year?: string | null;
  /** It would only begin after that session was over, so it never opens anything (#1741). */
  endedWithYear?: boolean;
  /** Whether the admin can still give it a last day, where that differs from having none (#1741). */
  canEnd?: boolean;
};

/** Running with no last day of the admin's own: one the year ends can still be ended sooner. */
const endable = (x: PersonAbility) => x.canEnd ?? x.to === null;
/** Held on the day or later. */
const holdsFrom = (x: PersonAbility, day: string) => !x.endedWithYear && (x.to === null || x.to >= day);

/** One person's place in a department that can carry access, with the department's name as the school has it. */
export type DepartmentPlace = AccessPlace & {
  staffId: string;
  department: string;
  /** What it gives starts only once the school uses Rahat's transport or library, as the Departments page's read says it. */
  accessWaits: boolean;
};

export type SetupKindReads = Pick<SetupReads, "sessions" | "classes"> &
  Pick<SetupTeachingReads, "sections"> & {
    /** The school's kinds, as the Staff page orders them: the Admin, Rahat's other defaults, then the school's own. */
    kinds(ctx: StaffToolContext): Promise<KindRow[]>;
    people(ctx: StaffToolContext): Promise<KindPerson[]>;
    /** Every ability at the school, ended or not, newest first. */
    abilities(ctx: StaffToolContext): Promise<PersonAbility[]>;
    /** Every place, ended or not, in a department that carries access (Finance, Medical, Transport, Library, the Office). */
    departmentPlaces(ctx: StaffToolContext): Promise<DepartmentPlace[]>;
  };

const rank = (key: string | null) => (key === null ? DEFAULT_KIND_KEYS.length + 1 : DEFAULT_KIND_KEYS.indexOf(key) === -1 ? DEFAULT_KIND_KEYS.length : DEFAULT_KIND_KEYS.indexOf(key));
const SCOPES = ["school", "classes", "section"] as const;

export const REAL_SETUP_KIND_READS: SetupKindReads = {
  sessions: REAL_SETUP_READS.sessions,
  classes: REAL_SETUP_READS.classes,
  sections: REAL_SETUP_TEACHING_READS.sections,
  async kinds(ctx) {
    const rows = readData(await ctx.db.from("staff_kinds").select("id, name, description, codes, reach, built_in_key, no_sign_in, status").eq("school_id", ctx.schoolId)) ?? [];
    return rows
      .map((k) => ({ id: k.id, name: k.name, description: k.description, codes: k.codes ?? [], reach: (k.reach === "own" ? "own" : "school") as KindReach, builtInKey: k.built_in_key, noSignIn: k.no_sign_in, retired: k.status === "retired" }))
      .sort((a, b) => rank(a.builtInKey) - rank(b.builtInKey) || a.name.localeCompare(b.name));
  },
  async people(ctx) {
    const rows = readData(await ctx.db.from("staff").select("id, full_name, email, user_id, bus_user_id, kind_id, left_on").eq("school_id", ctx.schoolId)) ?? [];
    return rows.map((p) => ({ id: p.id, name: p.full_name ?? p.email ?? "", kindId: p.kind_id, signsIn: p.user_id !== null || p.bus_user_id !== null, left: p.left_on !== null && p.left_on < ctx.today }));
  },
  async abilities(ctx) {
    const held =
      readData(
        await ctx.db
          .from("staff_abilities")
          .select("id, staff_id, code, given, scope, class_level_ids, section_id, valid_from, valid_to")
          .eq("school_id", ctx.schoolId)
          .order("valid_from", { ascending: false }),
      ) ?? [];
    const rows = await withLastDays(ctx.db, ctx.schoolId, ctx.today, held);
    return rows.map((a) => ({
      id: a.id,
      staffId: a.staff_id,
      code: a.code,
      given: a.given,
      scope: (SCOPES as readonly string[]).includes(a.scope) ? (a.scope as PersonAbility["scope"]) : "school",
      classIds: a.class_level_ids,
      sectionId: a.section_id,
      from: a.valid_from,
      to: a.valid_to,
      year: a.year,
      endedWithYear: a.endedWithYear,
      canEnd: a.canEnd,
    }));
  },
  async departmentPlaces(ctx) {
    const [departments, members, staff, transport, library] = await Promise.all([
      ctx.db.from("departments").select("id, name, built_in_key, is_on").eq("school_id", ctx.schoolId),
      ctx.db.from("department_members").select("staff_id, department_id, valid_from, valid_to, carries_access").eq("school_id", ctx.schoolId),
      ctx.db.from("staff").select("id, joined_on, left_on").eq("school_id", ctx.schoolId),
      ctx.db.rpc("transport_on", { s: ctx.schoolId }),
      ctx.db.rpc("library_on", { s: ctx.schoolId }),
    ]);
    const usesTransport = readData(transport) === true;
    const usesLibrary = readData(library) === true;
    const carrying = new Map((readData(departments) ?? []).filter((d) => departmentAccess(d.built_in_key) !== null).map((d) => [d.id, d] as const));
    const days = new Map((readData(staff) ?? []).map((p) => [p.id, p] as const));
    return (readData(members) ?? []).flatMap((m) => {
      const d = carrying.get(m.department_id);
      if (!d) return [];
      const person = days.get(m.staff_id);
      return [
        {
          staffId: m.staff_id,
          department: d.name,
          key: d.built_in_key,
          isOn: d.is_on,
          carriesAccess: m.carries_access,
          from: m.valid_from,
          to: m.valid_to,
          joinedOn: person?.joined_on ?? null,
          leftOn: person?.left_on ?? null,
          accessWaits: (departmentAccess(d.built_in_key) === "transport.manage" && !usesTransport) || (departmentAccess(d.built_in_key) === "library.manage" && !usesLibrary),
        },
      ];
    });
  },
};

/** Seeing children's health information, and what a place in Medical gives: seeing every child's and recording it. */
const SEES_HEALTH = "health.see";
const MEDICAL_GIVES: DepartmentAccessCode = "health.manage";
/**
 * Seeing salaries without recording them (See salaries, b22), and what a place in Finance gives: looking after salaries,
 * which shows every employee's payslips and records each month. Each shows every payslip, so taking one away leaves the
 * other showing them (part 54's review of #1582).
 */
const SEES_PAY = "pay.see";
const FINANCE_GIVES: DepartmentAccessCode = "pay.manage";

/** What a department's access lets a person do, as the bar's read of a person says it. */
const THROUGH: Record<DepartmentAccessCode, { does: string; may: string }> = {
  "pay.manage": { does: "Looks after salaries", may: "look after salaries" },
  "health.manage": { does: "Sees and records health information", may: "see and record health information" },
  "transport.manage": { does: "Looks after the school's buses and sees every child's stop", may: "look after the school's buses and see every child's stop" },
  "library.manage": { does: "Keeps the school's library and sees which books every person has", may: "keep the school's library and see which books every person has" },
  "pupils.admit": { does: "Admits children, records a child leaving and does the rest of the office's work", may: "admit children" },
};

/** A place's department in a sentence: "Finance", "the Office", or the name the school gave its Office. */
const placeWords = (d: DepartmentPlace) => (d.key === OFFICE_KEY ? officeInWords(d.department) : d.department);

const ADMIN_KEY = "admin";
/** Rahat's own Medical kind of account: with a place in Medical, the one way to record children's health information. */
const MEDICAL_KEY = "medical";
const KIND = z.string().trim().min(1).max(60);
const PERSON = z.string().trim().min(1).max(80);
const DATE = z.iso.date().nullable();
const KindCode = z.enum(KIND_CODES as unknown as [string, ...string[]]);
const AbilityCode = z.enum(ABILITY_CODES as unknown as [string, ...string[]]);

/** The catalogue as the model reads it: each code a kind may hold, with what it lets a person do. */
const catalogue = () =>
  KIND_CODES.map((code) => {
    const p = permission(code);
    return `${code}: ${sentenceOf(code)}${p && "notBuilt" in p ? ` (${p.notBuilt})` : ""}`;
  });

const ADMIN_FIXED = "The Admin kind is fixed: it sets the school up, manages staff, admits children and sees every record, and cannot be changed or retired.";
const NOT_FOR_ADMIN = "The Admin's account does what the Admin kind gives; abilities are for other staff.";
const NO_SIGN_IN = "never signs in, so there is nothing to give or take away.";
/** In its place for a driver or a marshal (docs/transport.md). */
const OWN_BUS = "signs in to their own bus only, so there is nothing to give or take away.";
const nothingToGive = (k: KindRow | null) => (isBusKind(k?.builtInKey) ? OWN_BUS : NO_SIGN_IN);

export function setupKindTools(ctx: StaffToolContext, reads: SetupKindReads = REAL_SETUP_KIND_READS): AnyRahatTool[] {
  async function load() {
    const [kinds, people] = await Promise.all([reads.kinds(ctx), reads.people(ctx)]);
    /** Who is on a kind now: those who have left are not counted, as the Staff page counts. */
    const onKind = (k: KindRow) => people.filter((p) => p.kindId === k.id && !p.left);
    return { kinds, people, onKind };
  }
  type Loaded = Awaited<ReturnType<typeof load>>;

  /** Where abilities apply, read only when one is shown or asked for. */
  async function places() {
    const s = sessionNamed(await reads.sessions(ctx), null);
    const [classes, sections] = await Promise.all([reads.classes(ctx), "id" in s ? reads.sections(ctx, s.id) : Promise.resolve([] as TeachSection[])]);
    const at = (a: PersonAbility) => ({
      scope: a.scope,
      classNames: (a.classIds ?? []).map((id) => classes.find((c) => c.id === id)?.name ?? "").filter(Boolean),
      section: a.sectionId ? (sections.find((x) => x.id === a.sectionId)?.label ?? `a Section of ${a.year ?? "another session"}`) : null,
    });
    const words = (a: PersonAbility) => abilityWords({ code: a.code, given: a.given, ...at(a) });
    /** Where an ability applies: "across the school", "in Class I", "in 4-A". */
    const where = (a: PersonAbility) => abilityWhere(at(a));
    return { classes, sections, words, where };
  }

  function kindOf(r: Loaded, asked: string | null): KindRow | ToolOutcome {
    const list = { kinds: r.kinds.map((k) => (k.retired ? `${k.name} (retired)` : k.name)) };
    if (!asked) return { output: { notFound: "Ask the admin which kind of account.", ...list }, line: "Which kind?" };
    const found = personNamed(r.kinds, asked);
    if (Array.isArray(found)) return { output: { notFound: `The school has no kind of account called "${asked}".`, ...list }, line: "Which kind?" };
    return found;
  }

  function personOf(r: Loaded, asked: string | null): KindPerson | ToolOutcome {
    if (!asked) return not("Ask the admin who.", "Who?");
    const found = personNamed(r.people, asked);
    if (Array.isArray(found)) {
      return found.length > 1
        ? { output: { several: `More than one person on the staff fits "${asked}": ask the admin which.`, people: found.slice(0, 10).map((p) => p.name) }, line: "Which person?" }
        : { output: { notFound: `No one on the staff is called "${asked}".` }, line: "Who?" };
    }
    return found;
  }

  /** A kind as the read gives it: what it is for, what it can do and for whom, who is on it. */
  function kindWords(r: Loaded, k: KindRow) {
    const preset = defaultKind(k.builtInKey);
    const changed = preset !== null && (preset.reach !== k.reach || inOrder(preset.codes).join() !== inOrder(k.codes).join());
    return {
      name: k.name,
      whatTheyDo: k.description,
      ...(k.builtInKey === ADMIN_KEY
        ? { fixed: ADMIN_FIXED }
        : k.noSignIn
          ? isBusKind(k.builtInKey)
            ? { ownBusOnly: "Its people sign in to their own bus only: its route, its stops and the children on it that day. It takes no ticks." }
            : { noSignIn: "On record only: its people never sign in, so it takes no ticks." }
          : { canDo: inOrder(k.codes).map(sentenceOf), reach: REACH_WORDS[k.reach] }),
      people: r.onKind(k).length,
      ...(k.retired ? { retired: "Nobody new can be put on it." } : {}),
      ...(preset ? { rahats: changed ? "One of Rahat's defaults, changed from Rahat's ticks" : "One of Rahat's defaults" } : { schoolsOwn: true }),
    };
  }

  const read: RahatTool<{ kind: string | null; person: string | null }> = {
    name: "kinds_of_account",
    does: "read",
    description:
      "The school's kinds of account, as the Staff page holds them: for each, what a person of that kind does, what it lets them do in Rahat, whose records that reaches (every child, or only the children in their care), how many people are on it, and whether it is retired or one of Rahat's defaults changed from Rahat's ticks; and the catalogue of what a kind can be allowed to do, by code. With kind, that kind and who is on it. With person, their kind, their own abilities (given beyond their kind, or taken away from it), now and earlier, and what a place in Finance, Medical, Transport or the Office gives them today. Only for the school's admin.",
    input: z.object({
      kind: KIND.nullable().describe('A kind\'s name ("Teacher", "Office"), or null'),
      person: PERSON.nullable().describe("A person's name, or null"),
    }),
    async run(a) {
      const no = notTheAdmin(ctx);
      if (no) return no;
      const r = await load();

      if (a.person) {
        const p = personOf(r, a.person);
        if ("output" in p) return p;
        const k = r.kinds.find((x) => x.id === p.kindId) ?? null;
        const [all, at, inDepartments] = await Promise.all([reads.abilities(ctx), places(), reads.departmentPlaces(ctx)]);
        const theirs = all.filter((x) => x.staffId === p.id);
        const inForce = (x: PersonAbility) => holdsFrom(x, ctx.today);
        const now = theirs.filter(inForce);
        const earlier = theirs.filter((x) => !inForce(x));
        // What a place in Finance, Medical, Transport or Library gives them today; a take-away for the whole school wins over it
        // (D5), but not over the Office's work, which everyone in it does (Harsh, 26 December 2026). Not for
        // the admin, who holds what the Admin kind gives and records no health information wherever they are (audit
        // F-003), or for someone who never signs in, who uses none of it (#1626's review).
        const through = new Set<string>();
        const usesPlaces = k?.builtInKey !== ADMIN_KEY && p.signsIn && !k?.noSignIn;
        for (const d of usesPlaces ? inDepartments : []) {
          const code = departmentAccess(d.key);
          if (d.staffId !== p.id || code === null || !placeGives(d, code, ctx.today)) continue;
          const taken = accessHasTick(code) && theirs.some((x) => x.code === code && !x.given && x.scope === "school" && x.from <= ctx.today && inForce(x));
          through.add(
            taken
              ? `${d.department} would let them ${THROUGH[code].may}, but that was taken away on their Staff page`
              : d.accessWaits
                ? `Will ${THROUGH[code].may} through ${d.department} once ${usesModuleWords(code)}, which it does not yet`
                : `${THROUGH[code].does} through ${placeWords(d)}`,
          );
        }
        // A take-away of "admit children" does nothing while a place in the Office gives it.
        const office = usesPlaces ? inDepartments.find((d) => d.staffId === p.id && d.key === OFFICE_KEY && placeGives(d, "pupils.admit", ctx.today)) : undefined;
        // What their kind stopped giving them when their place in the Office ended (my_staffing(), 20261226140000).
        const theirPlaces = inDepartments.filter((d) => d.staffId === p.id);
        const ended = usesPlaces ? officeWorkEnded({ kind: k, left: p.left }, theirs, theirPlaces, ctx.today) : null;
        const endedIn = theirPlaces.find((d) => d.key === OFFICE_KEY)?.department ?? "";
        return {
          output: {
            person: p.name,
            kind: k ? kindWords(r, k) : "No kind of account",
            abilitiesNow: now.map(
              (x) =>
                `${at.words(x)} (${x.to === null ? `from ${formatDate(x.from)}` : `${formatDate(x.from)} to ${formatDate(x.to)}`}${office && takesOfficeWork(x) ? `; ${officeOutweighsWords(office.department)}` : ""})`,
            ),
            ...(earlier.length > 0 ? { abilitiesEarlier: earlier.slice(0, 30).map((x) => `${at.words(x)} (${x.endedWithYear ? `ended with ${x.year}` : `${formatDate(x.from)} to ${formatDate(x.to)}`})`) } : {}),
            ...(through.size > 0 ? { throughDepartments: [...through] } : {}),
            ...(ended !== null ? { noLongerAdmits: officeEndedWords(p.name, endedIn, formatDate(ended), officeWorkByName(theirs, ctx.today)) } : {}),
            ...(k?.builtInKey === ADMIN_KEY ? { noAbilities: NOT_FOR_ADMIN } : !p.signsIn || k?.noSignIn ? { noAbilities: `${p.name} ${nothingToGive(k)}` } : {}),
            ...(p.left ? { left: "They have left the school." } : {}),
          },
          line: `${p.name}: ${now.length} abilit${now.length === 1 ? "y" : "ies"}`,
        };
      }

      if (a.kind) {
        const k = kindOf(r, a.kind);
        if ("output" in k) return k;
        const on = r.onKind(k);
        return {
          output: { ...kindWords(r, k), peopleOnIt: on.slice(0, 60).map((p) => p.name), ...(on.length > 60 ? { more: on.length - 60 } : {}), catalogue: catalogue() },
          line: `${k.name}: ${on.length} on it`,
        };
      }

      return { output: { kinds: r.kinds.map((k) => kindWords(r, k)), catalogue: catalogue() }, line: `${r.kinds.length} kinds of account` };
    },
  };

  type KindAsk = {
    do: "add" | "change" | "back_to_default" | "retire" | "use_again";
    kind: string | null;
    name: string | null;
    description: string | null;
    reach: KindReach | null;
    can: string[] | null;
    add: string[] | null;
    remove: string[] | null;
  };

  const changeKind: RahatTool<KindAsk> = {
    name: "change_kind_of_account",
    does: "draft",
    description: [
      "Proposes, as a card, one of the Staff page's steps on the school's kinds of account: add a kind (its name, what a person of that kind does, and the codes it can do); change a kind's name, description, codes or reach; put one of Rahat's defaults back to Rahat's ticks and reach (back_to_default, keeping the school's name and description); retire a kind (nobody new is put on it; those on it keep it); or use a retired one again.",
      "Codes are from the catalogue kinds_of_account gives. For add, can is every code the kind gets. For change, can replaces the whole list, or add and remove tick and untick codes on what it has. reach is school (every child) or own (only the children in their care: their Class teacher's Section, the groups they teach, the Classes they are in charge of). School set-up and managing staff stay the Admin's and are never on a kind; the Admin kind is fixed; a kind whose people never sign in takes no codes.",
      "Before adding a kind, look at the school's kinds with kinds_of_account: when one already covers the job (such as Library and laboratory for a librarian), say so and offer it instead of a new one.",
      "Everyone on a kind gets a change at once. Every step can be undone from the card except where the kind changed since. It changes nothing until the admin presses Approve. Only for the school's admin.",
    ].join(" "),
    input: z.object({
      do: z.enum(["add", "change", "back_to_default", "retire", "use_again"]),
      kind: KIND.nullable().describe("The kind's name as the school has it, for every step but add"),
      name: KIND.nullable().describe("For add, the new kind's name; for change, a new name, or null to keep it"),
      description: z.string().trim().min(1).max(800).nullable().describe("What a person of this kind does, in the admin's own words; never write one they did not give: ask them. For change, null to keep it"),
      reach: z.enum(["school", "own"]).nullable().describe("school or own; null for every child on add, or to keep it on change"),
      can: z.array(KindCode).max(40).nullable(),
      add: z.array(KindCode).max(40).nullable(),
      remove: z.array(KindCode).max(40).nullable(),
    }),
    async run(a) {
      const no = notTheAdmin(ctx);
      if (no) return no;
      const r = await load();

      if (a.do === "add") {
        if (!a.name) return not("Ask the admin what the new kind of account is called, such as Bus conductor.", "Which name?");
        if (!a.description) return not("Ask the admin what a person of this kind does, in plain words: it is written on the kind.", "What do they do?");
        const twin = r.kinds.find((k) => squash(k.name) === squash(a.name!));
        if (twin) return not(`The school already has a kind called ${twin.name}${twin.retired ? ", retired: use it again instead" : ""}.`, "Already there");
        const codes = inOrder(a.can ?? a.add ?? []);
        const c = KindMake.safeParse({ schoolId: ctx.schoolId, name: a.name, description: a.description, reach: a.reach ?? "school", ticks: ticksFor(codes) });
        if (!c.success) return not("That name or description is too long for a kind of account.", "Too long");
        return card(MAKE_KIND_TOOL, SETUP_KIND_TITLES.make(c.data.name), c.data, false, `add ${c.data.name}`);
      }

      const k = kindOf(r, a.kind);
      if ("output" in k) return k;
      if (k.builtInKey === ADMIN_KEY) return not(ADMIN_FIXED, "Fixed");
      const holders = r.onKind(k).length;

      if (a.do === "change") {
        const had = inOrder(k.codes);
        const codes = a.can ? inOrder(a.can) : inOrder([...had.filter((c) => !(a.remove ?? []).includes(c)), ...(a.add ?? [])]);
        if (k.noSignIn && codes.length > 0) return not(`${k.name}'s people ${isBusKind(k.builtInKey) ? "sign in to their own bus only" : "never sign in"}, so it takes no codes.`, "No sign-in");
        const name = a.name ?? k.name;
        const description = a.description ?? k.description;
        if (!description) return not(`Ask the admin what a person of ${k.name} does: a kind needs a description.`, "What do they do?");
        if (name !== k.name && r.kinds.some((x) => x.id !== k.id && squash(x.name) === squash(name))) return not(`The school already has a kind called ${name}.`, "Already there");
        const reach = a.reach ?? k.reach;
        if (name === k.name && description === k.description && reach === k.reach && codes.join() === had.join()) return not(`That is how ${k.name} is already.`, "No change");
        const c = KindChange.safeParse({
          schoolId: ctx.schoolId,
          kindId: k.id,
          before: { name: k.name, description: k.description, reach: k.reach, codes: had },
          name,
          description,
          reach,
          ticks: ticksFor(codes),
          noSignIn: k.noSignIn,
          holders,
        });
        if (!c.success) return not("That name or description is too long for a kind of account.", "Too long");
        return card(CHANGE_KIND_TOOL, SETUP_KIND_TITLES.change(k.name), c.data, false, `change ${k.name}`);
      }

      if (a.do === "back_to_default") {
        const preset = defaultKind(k.builtInKey);
        if (!preset) return not(`${k.name} is the school's own kind, so there is no Rahat's default to go back to.`, "School's own");
        const codes = inOrder(preset.codes);
        if (preset.reach === k.reach && codes.join() === inOrder(k.codes).join()) return not(`${k.name} has Rahat's default ticks already.`, "Already so");
        const c = KindReset.safeParse({ schoolId: ctx.schoolId, kindId: k.id, name: k.name, before: { codes: inOrder(k.codes), reach: k.reach }, codes, reach: preset.reach, holders });
        if (!c.success) return not("This could not be put on a card.", "Nothing to propose");
        return card(RESET_KIND_TOOL, SETUP_KIND_TITLES.reset(k.name), c.data, false, `put ${k.name} back to Rahat's default`);
      }

      const inUse = a.do === "use_again";
      if (k.retired !== inUse) return not(inUse ? `${k.name} is in use already.` : `${k.name} is retired already.`, "Already so");
      const c = KindInUse.safeParse({ schoolId: ctx.schoolId, kindId: k.id, name: k.name, inUse, holders });
      if (!c.success) return not("This could not be put on a card.", "Nothing to propose");
      return card(KIND_IN_USE_TOOL, SETUP_KIND_TITLES.inUse(k.name, inUse), c.data, false, inUse ? `use ${k.name} again` : `retire ${k.name}`);
    },
  };

  type AbilityAsk = {
    do: "give" | "take_away" | "end";
    person: string | null;
    ability: string | null;
    where: "school" | "classes" | "section" | null;
    classes: string[] | null;
    section: string | null;
    on: string | null;
  };

  const changeAbility: RahatTool<AbilityAsk> = {
    name: "change_ability",
    does: "draft",
    description: [
      "Proposes, as a card, one of a person's own page's steps on their abilities, beyond what their kind of account gives: give gives them one (such as health.see, to see children's health; health.manage is the medical room's, and only Rahat's Medical kind or a place in the Medical department records it; pay.see, See salaries, shows every employee's payslips and records none, while pay.manage, Look after salaries, shows and records them); take_away takes away one their kind gives, or that their place in Finance (pay.manage), Medical (health.manage), Transport (transport.manage) or Library (library.manage) gives, for them alone, but never admitting children (pupils.admit) from someone in the Office, whose place there gives it whatever is taken away: end their place in it instead; end ends one of theirs on its last day.",
      "ability is a code from the catalogue kinds_of_account gives, for a feature Rahat has built. where is school (the default), classes (with classes, by name) or section (with section, its label, this session). on is the first day for give and take_away and the last day for end, YYYY-MM-DD; null for today. None of these can be undone from the card. Never for the admin, or for someone who never signs in. It changes nothing until the admin presses Approve. Only for the school's admin.",
    ].join(" "),
    input: z.object({
      do: z.enum(["give", "take_away", "end"]),
      person: PERSON.nullable(),
      ability: AbilityCode.nullable(),
      where: z.enum(["school", "classes", "section"]).nullable(),
      classes: z.array(z.string().trim().min(1).max(40)).max(30).nullable(),
      section: z.string().trim().min(1).max(40).nullable(),
      on: DATE.describe("YYYY-MM-DD, or null for today"),
    }),
    async run(a) {
      const no = notTheAdmin(ctx);
      if (no) return no;
      const r = await load();
      const p = personOf(r, a.person);
      if ("output" in p) return p;
      const k = r.kinds.find((x) => x.id === p.kindId) ?? null;
      if (k?.builtInKey === ADMIN_KEY) return not(NOT_FOR_ADMIN, "Not for the Admin");
      if (!p.signsIn || k?.noSignIn) return not(`${p.name} ${nothingToGive(k)}`, "No sign-in");
      if (!a.ability) return { output: { notFound: "Ask the admin which ability.", abilities: ABILITY_CODES.map((c) => `${c}: ${sentenceOf(c)}`) }, line: "Which ability?" };
      const code = a.ability;
      const [all, at, inDepartments] = await Promise.all([reads.abilities(ctx), places(), reads.departmentPlaces(ctx)]);
      const day = a.on ?? ctx.today;

      let section: TeachSection | null = null;
      if (a.section) {
        const x = findSection(at.sections, a.section);
        if (!x) return { output: { notFound: `No Section called "${a.section}" this session.`, sections: at.sections.map((s) => s.label) }, line: "Which Section?" };
        section = at.sections.find((s) => s.id === x.id)!;
      }
      const classes: SetupClass[] = [];
      for (const asked of a.classes ?? []) {
        const c = classNamed(at.classes, asked);
        if (!c) return { output: { notFound: `No Class called "${asked}".`, classes: at.classes.map((x) => x.name) }, line: "Which Class?" };
        if (!classes.includes(c)) classes.push(c);
      }
      const scope = a.where ?? (section ? "section" : classes.length > 0 ? "classes" : "school");
      // A named Class or Section the card would not carry is asked about, never dropped (#1557).
      if ((section && scope !== "section") || (classes.length > 0 && scope !== "classes")) {
        const left = andWords([...(scope === "classes" ? [] : classes.map((c) => c.name)), ...(section && scope !== "section" ? [section.label] : [])]);
        return not(`With where "${scope}", ${left} would be left out: ask the admin where it applies.`, "Where?");
      }
      if (scope === "section" && !section) return { output: { notFound: "Ask the admin which Section.", sections: at.sections.map((s) => s.label) }, line: "Which Section?" };
      if (scope === "classes" && classes.length === 0) return { output: { notFound: "Ask the admin which Classes.", classes: at.classes.map((x) => x.name) }, line: "Which Classes?" };
      const sameClasses = (x: PersonAbility) => inOrderIds(x.classIds ?? []) === inOrderIds(classes.map((c) => c.id));
      const placeFits = (x: PersonAbility) =>
        (a.where === null && !section && classes.length === 0) || (x.scope === scope && (scope !== "section" || x.sectionId === section?.id) && (scope !== "classes" || sameClasses(x)));

      if (a.do === "end") {
        const running = all.filter((x) => x.staffId === p.id && x.code === code && endable(x));
        const theirs = running.filter(placeFits);
        if (theirs.length === 0) {
          return running.length > 0
            ? not(`${p.name} has it only as ${andWords(running.map(at.words))}, not just for what was named, and an end ends all of it: ask the admin.`, "Held differently")
            : not(`${p.name} has no ability to ${sentenceOf(code).toLowerCase()} running now, with no last day set.`, "None running");
        }
        if (theirs.length > 1) return { output: { several: `${p.name} has that ability more than once: ask the admin which.`, abilities: theirs.map(at.words) }, line: "Which one?" };
        const x = theirs[0]!;
        if (day < x.from) return not(`It has held since ${formatDate(x.from)}: its last day can't be before that.`, "Before it started");
        const c = AbilityEnd.safeParse({ abilityId: x.id, person: p.name, what: at.words(x), from: x.from, on: day });
        if (!c.success) return not("This could not be put on a card.", "Nothing to propose");
        return card(END_ABILITY_TOOL, SETUP_KIND_TITLES.end(p.name), c.data, true, `end ${p.name}'s ability`);
      }

      if (p.left) return not(`${p.name} has left the school.`, "Has left");
      const given = a.do === "give";
      // The Office's work ends with the place, whatever their kind gives (my_staffing(), 20261226140000), so from then it
      // can be given to them by name, and there is nothing of their kind's to take away. A day before today is asked about today: the place may have ended since.
      // What was given to them by name is weighed below (own), so none of it is passed here.
      const officeEnded = code === departmentAccess(OFFICE_KEY) ? officeWorkEnded({ kind: k, left: false }, [], inDepartments.filter((d) => d.staffId === p.id), day > ctx.today ? day : ctx.today) : null;
      const kindGives = k !== null && k.codes.includes(code) && officeEnded === null;
      // A place in Finance, Medical or Transport gives its access for the whole school, as a kind would, and a take-away wins over it
      // from its first day, so a place that begins after that day counts too (#967).
      // A place in the Office is no such source: no take-away wins over it, so the card is refused below. One dated
      // before today is asked about today, since the place may have begun after that day (#1852's review).
      const placeGiving = (c: string) => inDepartments.find((d) => d.staffId === p.id && d.key !== OFFICE_KEY && placeGivesOnOrAfter(d, c, day));
      const officePlace = given ? undefined : inDepartments.find((d) => d.staffId === p.id && d.key === OFFICE_KEY && placeGives(d, code, day > ctx.today ? day : ctx.today));
      if (officePlace) return not(officeAdmitsWords(p.name, officePlace.department), "In the Office");
      const departmentGives = placeGiving(code);
      // A take-away of a code that reaches everything this card would, from the day on and with no last day: whatever
      // gives that code is gone there for good. One with a last day, one for fewer Classes or another Section, one that
      // has not begun or someone else's leaves its source standing (#1626's review).
      const takenAwayHere = (c: string) =>
        all.some(
          (x) =>
            x.staffId === p.id &&
            x.code === c &&
            !x.given &&
            x.from <= day &&
            x.to === null &&
            (x.scope === "school" ||
              (scope === "classes" && x.scope === "classes" && classes.every((cl) => (x.classIds ?? []).includes(cl.id))) ||
              (scope === "section" && ((x.scope === "section" && x.sectionId === section!.id) || (x.scope === "classes" && (x.classIds ?? []).includes(section!.classId))))),
        );
      /** An ability of their own that gives a code on the day or later, one with no last day first (#1626's third review). */
      const ownOf = (c: string): PersonAbility | undefined => {
        const mine = all.filter((x) => x.staffId === p.id && x.code === c && x.given && holdsFrom(x, day));
        return mine.find(endable) ?? mine[0];
      };
      /**
       * How an ability of their own stops: one with no last day, by an end the bar can propose; one with a last day runs
       * to it, since the bar and their page under Staff end only an ability with none, and their page can still take it
       * away from a day, which wins over it (#1626's third review).
       */
      const ownStops = (x: PersonAbility): { end?: string; lasts?: string } =>
        endable(x)
          ? { end: `end what they were given on its own (${at.words(x)})` }
          : { lasts: `what they were given on its own (${at.words(x)}) holds until its last day, ${formatDate(x.to)}, unless it is taken away from an earlier day on their page under Staff` };
      /**
       * What else gives a code, named as facts the admin can check on their page (their kind, a place in a department, an
       * ability of their own), never as whose children that leaves them seeing: the database works that out from every
       * take-away, first day and Class, and the card does not guess it (#1626's review). Recording children's health
       * information takes Rahat's own Medical kind or a place in Medical (schools_i_record_health(), 20261221200000): a
       * school's own kind or an ability of their own that gives health.manage only shows it (#1626's third review).
       */
      const alsoBy = (c: string, withPlace: boolean): Source[] => {
        if (takenAwayHere(c)) return [];
        const by: Source[] = [];
        if (k?.codes.includes(c)) by.push({ words: `their kind of account (${k.name})`, records: c === MEDICAL_GIVES && k.builtInKey === MEDICAL_KEY });
        const place = withPlace ? placeGiving(c) : undefined;
        if (place) by.push({ words: `their place in ${place.department}`, records: c === MEDICAL_GIVES });
        const own = ownOf(c);
        if (own) by.push({ words: "an ability given to them on its own", records: false, own });
        return by;
      };
      /** "Their place in Medical lets Sunita see and record children's health information, and an ability given to them on
       * its own lets them see it": who records it and who only sees it, as the database decides (#1626's third review). */
      const healthBy = (by: Source[], still: boolean): string => {
        const lets = (n: number) => `${still ? "still " : ""}${n > 1 ? "let" : "lets"}`;
        const records = by.filter((x) => x.records);
        const sees = by.filter((x) => !x.records);
        const parts: string[] = [];
        if (records.length > 0) parts.push(`${andWords(records.map((x) => x.words))} ${lets(records.length)} ${p.name} see and record children's health information`);
        if (sees.length > 0) parts.push(`${andWords(sees.map((x) => x.words))} ${lets(sees.length)} ${records.length > 0 ? "them see it" : `${p.name} see children's health information`}`);
        return upFirst(parts.join(", and "));
      };
      /** "Their place in Finance lets Tarun look after salaries, which shows every employee's payslips" (b22). */
      const payBy = (by: Source[], still: boolean): string =>
        upFirst(`${andWords(by.map((x) => x.words))} ${still ? "still " : ""}${by.length > 1 ? "let" : "lets"} ${p.name} look after salaries, which shows every employee's payslips`);
      /**
       * How to stop what gives health.manage (or pay.manage), and an ability of their own to see it: a take-away where
       * their kind or a place gives it (it wins over an ability of their own too), an end where they were given it on its
       * own with no last day, or the last day it runs to.
       */
      const stopThrough = (gives: DepartmentAccessCode, by: Source[], ownSee: PersonAbility | undefined): string => {
        const fromKindOrPlace = by.some((x) => x.own === undefined);
        const own = [...(fromKindOrPlace ? [] : by.flatMap((x) => (x.own ? [x.own] : []))), ...(ownSee ? [ownSee] : [])].map(ownStops);
        const steps = [...(fromKindOrPlace ? [`take away ${gives}`] : []), ...own.flatMap((x) => (x.end ? [x.end] : []))];
        const lasts = own.flatMap((x) => (x.lasts ? [x.lasts] : []));
        return [...(steps.length > 0 ? [`to stop it, ${andWords(steps)}`] : []), ...lasts].join("; ");
      };
      if (given && kindGives && k!.reach === "school") return not(`${p.name}'s kind of account, ${k!.name}, already lets them ${sentenceOf(code).toLowerCase()} for every child.`, "Already has it");
      // What gives health.manage (Rahat's Medical kind, a school's own kind, a place in Medical or an ability of their
      // own) shows children's health information too, and a take-away of only seeing it (health.see) leaves that
      // standing: the health.see card names it, and with nothing to take away the admin is pointed to it (#1626's review).
      const managedBy = !given && code === SEES_HEALTH ? alsoBy(MEDICAL_GIVES, true) : [];
      // The same for salaries: what gives pay.manage (a kind, a place in Finance or an ability of their own) shows every
      // payslip too, so a take-away of only seeing them (pay.see) leaves it standing (part 54's review of #1582).
      const paidBy = !given && code === SEES_PAY ? alsoBy(FINANCE_GIVES, true) : [];
      if (!given && !kindGives && !departmentGives) {
        const own = ownOf(code);
        if (managedBy.length > 0) {
          return not(`${healthBy(managedBy, false)} (${MEDICAL_GIVES}), so taking away only seeing it (${SEES_HEALTH}) would not stop it: ${stopThrough(MEDICAL_GIVES, managedBy, own)}.`, "Shown another way");
        }
        if (paidBy.length > 0) {
          return not(`${payBy(paidBy, false)} (${FINANCE_GIVES}), so taking away only seeing them (${SEES_PAY}) would not stop it: ${stopThrough(FINANCE_GIVES, paidBy, own)}.`, "Shown another way");
        }
        const stops = own ? ownStops(own) : undefined;
        if (officeEnded !== null && !own) {
          const office = inDepartments.find((d) => d.staffId === p.id && d.key === OFFICE_KEY)!.department;
          return not(`${officeEnded < ctx.today ? officeEndedWords(p.name, office, formatDate(officeEnded), officeWorkByName(all.filter((x) => x.staffId === p.id), ctx.today)) : officeEndsWords(p.name, office, formatDate(officeEnded))} So there is nothing to take away.`, "Nothing to take away");
        }
        return not(
          `${k ? `${p.name}'s kind of account, ${k.name},` : "Their kind of account"} doesn't give that, so there is nothing to take away${stops?.end ? `: they were given it on its own, so end that instead (${at.words(own!)})` : stops?.lasts ? `: ${stops.lasts}` : ""}.`,
          "Nothing to take away",
        );
      }
      const through = !given && !kindGives && departmentGives ? departmentGives.department : undefined;
      // Taking away what a place in Medical gives from someone whose kind or own ability also lets them see health
      // information: the card names what else gives it and leaves that as it is (#1626's review).
      const seenAlsoBy = through !== undefined && code === MEDICAL_GIVES ? alsoBy(SEES_HEALTH, false) : [];
      // Taking away looking after salaries, from their kind or their place in Finance, from someone whom See salaries
      // still lets see every payslip, from their kind or an ability of their own: the card names it and leaves it as it
      // is (part 54's review of #1582). No place gives See salaries.
      const paySeenAlsoBy = !given && code === FINANCE_GIVES ? alsoBy(SEES_PAY, false) : [];
      const same = all.find(
        (x) =>
          x.staffId === p.id &&
          x.code === code &&
          x.given === given &&
          holdsFrom(x, day) &&
          x.scope === scope &&
          (scope !== "section" || x.sectionId === section?.id) &&
          (scope !== "classes" || sameClasses(x)),
      );
      if (same) {
        // Seeing it already taken away while what gives health.manage still shows it: the answer says so, never only
        // "has that already" (#1626's third review).
        if (managedBy.length > 0) return not(`${p.name} has that already: ${at.words(same)}. ${healthBy(managedBy, true)} (${MEDICAL_GIVES}): ${stopThrough(MEDICAL_GIVES, managedBy, undefined)}.`, "Shown another way");
        if (paidBy.length > 0) return not(`${p.name} has that already: ${at.words(same)}. ${payBy(paidBy, true)} (${FINANCE_GIVES}): ${stopThrough(FINANCE_GIVES, paidBy, undefined)}.`, "Shown another way");
        return not(`${p.name} has that already: ${at.words(same)}.`, "Already so");
      }
      const c = AbilityGive.safeParse({
        staffId: p.id,
        person: p.name,
        code,
        given,
        scope,
        classIds: scope === "classes" ? classes.map((x) => x.id) : [],
        classNames: scope === "classes" ? classes.map((x) => x.name) : [],
        sectionId: scope === "section" ? section!.id : null,
        section: scope === "section" ? section!.label : null,
        from: day,
        // The card names what gives it: the kind when it does, otherwise the place.
        ...(through !== undefined ? { through } : {}),
        ...(seenAlsoBy.length > 0 ? { seenAlsoBy: andWords(seenAlsoBy.map((x) => x.words)) } : {}),
        ...(managedBy.some((x) => x.records) ? { managedAlsoBy: andWords(managedBy.filter((x) => x.records).map((x) => x.words)) } : {}),
        ...(managedBy.some((x) => !x.records) ? { managedSeenBy: andWords(managedBy.filter((x) => !x.records).map((x) => x.words)) } : {}),
        ...(paySeenAlsoBy.length > 0 ? { paySeenAlsoBy: andWords(paySeenAlsoBy.map((x) => x.words)) } : {}),
        ...(paidBy.length > 0 ? { paidAlsoBy: andWords(paidBy.map((x) => x.words)) } : {}),
      });
      if (!c.success) return not("This could not be put on a card.", "Nothing to propose");
      return card(GIVE_ABILITY_TOOL, SETUP_KIND_TITLES.give(p.name, given), c.data, true, `${given ? "give" : "take away from"} ${p.name}: ${canWords([code])}`);
    },
  };

  return [changeAbility, changeKind, read];
}

/** One thing that gives a code: what the admin is told, whether it records children's health information, and the
 * person's own ability when it is one. */
type Source = { words: string; records: boolean; own?: PersonAbility };

const inOrderIds = (ids: readonly string[]) => [...ids].sort().join();
const upFirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
