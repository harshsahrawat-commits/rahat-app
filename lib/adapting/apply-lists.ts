/**
 * Which records of a school's staff list and student list go into Rahat when
 * its week-two plan is applied (docs/adapting-plan.md, section 5.5). The
 * lists are loaded by the loader's import code (./apply-lists-db.ts); this
 * decides, before that, who on them the school already has.
 *
 * NOBODY TWICE. A school may already hold some of its people: the admin put
 * the principal in, or an earlier version of the plan loaded an older list.
 * Someone is the same person by their name and an email or an admission
 * number, or by one of them where nothing else speaks against it. Whoever is already there is left
 * exactly as they are, and what the list says differently is told to the
 * Rahat team, never written over the school's own record. Where Rahat cannot
 * tell, it does not guess: nothing is applied and the names are given.
 *
 * NO MODEL. Pure: no database, no file.
 */

import { orderWithNew, suggestedPlacement } from "@/app/[school]/admin/classes/helpers";
import { dayInWords, rangeInWords } from "@/lib/school/dates";
import { sectionLabel } from "@/lib/school/labels";
import type { StaffRecord } from "./staff-list";
import { wordsKey, type ChildRecord, type ClassRecord, type GuardianLinkRecord, type GuardianRecord, type PlaceRecord, type SectionRecord } from "./student-list";

/** The two lists, as the Rahat team reads their names. */
export type ListName = "staff list" | "student list";

const NAMES_SHOWN = 10;
/** Names in one line, a long list cut with how many more there are. */
function names(all: readonly string[]): string {
  const shown = all.slice(0, NAMES_SHOWN);
  const more = all.length - shown.length;
  if (more > 0) return `${shown.join(", ")} and ${more} more`;
  return shown.length > 1 ? `${shown.slice(0, -1).join(", ")} and ${shown.at(-1)}` : (shown[0] ?? "");
}
const many = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;
const people = (n: number, who: "staff" | "children") => (who === "staff" ? many(n, "member of staff", "staff") : many(n, "child", "children"));

export const LIST_WORDS = {
  // Why nothing was applied.
  noFile: "The school's student list could not be opened, so nothing was applied. Try again.",
  fileChanged: "The school's student list is no longer the file the Rahat team checked, so nothing was applied. Hand it over and read it again.",
  changed: "The school's student list reads differently now than when the Rahat team checked it, so nothing was applied. Read it again and make a new version of the plan.",
  failed: "The school's student list could not be read again, so nothing was applied. Try again.",
  notKept: (list: ListName) => `The reading of the ${list} cannot be opened, so nothing was applied. Read the list again and make a new version of the plan.`,
  refused: (list: ListName) => `Rahat's own rules refuse some of the ${list}, so nothing was applied:`,
  sessionDays: (name: string, list: string, inRahat: string) =>
    `The student list is for ${name}, ${list}, and in Rahat ${name} is ${inRahat}. Nothing was applied: correct the days in one of them first.`,
  unsureStaff: (who: readonly string[]) =>
    `Rahat cannot tell whether ${names(who)} on the staff list ${who.length === 1 ? "is" : "are"} already on the school's staff or someone else with the same name or email, so nothing was applied. For one person, write the same name and the same email or phone on the list and on their account; for two, give each an email and a phone of their own. Then read the list again and make a new version of the plan.`,
  unsureChildren: (who: readonly string[]) =>
    `Rahat cannot tell whether ${names(who)} on the student list ${who.length === 1 ? "is" : "are"} already in the school or someone else with the same name or admission number, so nothing was applied. For one child, write the same name and the same admission number or date of birth on the list and on their record; for two, give each a number and a date of birth of their own. Then read the list again and make a new version of the plan.`,
  // What the Rahat team should know once it is applied.
  already: (list: ListName, n: number, who: "staff" | "children") => `${people(n, who)} on the ${list} ${n === 1 ? "was" : "were"} already in Rahat, and ${n === 1 ? "is" : "are"} left as they are.`,
  otherName: (onList: string, inRahat: string, by: "email" | "admission number") => `${onList} on the list is ${inRahat} in Rahat: they have the same ${by}.`,
  otherKind: (name: string, inRahat: string, onList: string) => `${name} is ${inRahat} in Rahat and ${onList} on the staff list.`,
  otherNumber: (name: string, inRahat: string, onList: string) => `${name} has the admission number ${inRahat} in Rahat and ${onList} on the student list.`,
  section: (name: string, inRahat: string, onList: string) => `${name} is in ${inRahat} in Rahat and in ${onList} on the student list.`,
  lastDay: (name: string, day: string) => `${name}'s last day on the staff list, ${day}, is not in Rahat: the admin gives it on their account.`,
  parentAgain: (who: readonly string[]) =>
    `${names(who)}, ${who.length === 1 ? "a parent" : "parents"} on the student list, may be the ${who.length === 1 ? "parent" : "parents"} of the same name already in Rahat. Their phone or email does not settle it, so ${who.length === 1 ? "the new child has a parent record" : "the new children have parent records"} of their own.`,
  notCurrent: (list: string, current: string) => `The student list is for ${list}, and the school's current session in Rahat is ${current}, so the count leaves the list's children out.`,
  left: (name: string) => `${name} is on the list, and has left the school in Rahat.`,
  moreLike: (n: number) => `${many(n, "more difference", "more differences")} like these.`,
  waiting: (list: ListName, who: readonly string[]) =>
    `${names(who)} on the ${list} ${who.length === 1 ? "joins" : "join"} later and ${who.length === 1 ? "is" : "are"} not in Rahat yet: put the plan back and apply it again on that day.`,
  didNotFit: (list: ListName, rows: readonly number[]) => `${many(rows.length, "row", "rows")} of the ${list} did not fit and ${rows.length === 1 ? "is" : "are"} not in Rahat: ${rows.length === 1 ? "row" : "rows"} ${names(rows.map(String))}.`,
  cutShort: (list: ListName) => `The ${list} is longer than Rahat reads in one go: the rows after that are not in Rahat.`,
  byHand: (what: readonly string[]) => `Still to set up by hand from the school's documents: ${names(what)}.`,
  // Why a put back leaves them.
  stay: "the staff and children a plan loads stay, marked as loaded by the plan",
} as const;

/** How a person's, a Class's or a Section's name is compared: as the student list's reader does, its words whatever their case, spaces, full stops or hyphens. */
const nameKey = wordsKey;
/** Whether one name is the other with a word more: "Anita Sharma" and "Anita R Sharma". */
function oneInTheOther(a: string, b: string): boolean {
  const [x, y] = [a, b].map((n) => new Set(nameKey(n).split(" ")));
  const within = (inner: Set<string>, outer: Set<string>) => [...inner].every((w) => outer.has(w));
  return within(x!, y!) || within(y!, x!);
}
const emailKey = (email: string | null | undefined) => (email ? email.trim().toLowerCase() : null);
/** A phone's last ten digits: an Indian number with or without its 91. */
const phoneKey = (phone: string | null | undefined) => (phone ? phone.replace(/\D/g, "").slice(-10) : null);

// ─── who is who ──────────────────────────────────────────────────────────────

type Says = "same" | "other" | "unsure";

/**
 * Who on a list is whom in Rahat. By their name and the key both carry (an
 * email, an admission number) first; then by the key under another name,
 * where `renamed` says so (`alone`: nobody else on either side carries the
 * key, and neither name is anyone else's on the other side); then by name,
 * where exactly one person could be them and nobody else on the list could be
 * that person. Whoever is left "unsure" stops the applying.
 */
export function matchUp<T extends { id: string; name: string }>(
  onList: readonly T[],
  inRahat: readonly T[],
  key: (one: T) => string | null,
  renamed: (listed: T, held: T, alone: boolean) => Says,
  says: (listed: T, held: T) => Says,
): { matched: Map<string, T>; unsure: string[] } {
  const matched = new Map<string, T>();
  const taken = new Set<string>();
  const unsure = new Set<T>();
  const group = (all: readonly T[], by: (one: T) => string | null) => {
    const groups = new Map<string, T[]>();
    for (const one of all) {
      const k = by(one);
      if (k !== null) groups.set(k, [...(groups.get(k) ?? []), one]);
    }
    return groups;
  };
  const match = (listed: T, held: T) => {
    matched.set(listed.id, held);
    taken.add(held.id);
  };
  const [listKeys, heldKeys] = [group(onList, key), group(inRahat, key)];
  const carriers = (listed: T) => heldKeys.get(key(listed) ?? "") ?? [];
  for (const listed of onList) {
    const held = carriers(listed).find((h) => !taken.has(h.id) && nameKey(h.name) === nameKey(listed.name));
    if (held) match(listed, held);
  }
  const [listNames, heldNames] = [onList, inRahat].map((all) => new Set(all.map((one) => nameKey(one.name))));
  for (const listed of onList) {
    if (matched.has(listed.id)) continue;
    const held = carriers(listed).find((h) => !taken.has(h.id));
    if (!held) continue;
    const alone = carriers(listed).length === 1 && listKeys.get(key(listed)!)!.length === 1 && !listNames!.has(nameKey(held.name)) && !heldNames!.has(nameKey(listed.name));
    const is = renamed(listed, held, alone);
    if (is === "same") match(listed, held);
    if (is === "unsure") unsure.add(listed);
  }
  const byName = group(
    inRahat.filter((h) => !taken.has(h.id)),
    (h) => nameKey(h.name),
  );
  const couldBe = new Map<T, T[]>();
  const claims = new Map<string, number>();
  for (const listed of onList) {
    if (matched.has(listed.id) || unsure.has(listed)) continue;
    const near = (byName.get(nameKey(listed.name)) ?? []).map((held) => ({ held, is: says(listed, held) })).filter((n) => n.is !== "other");
    if (near.length === 0) continue;
    if (near.length > 1 || near[0]!.is === "unsure") unsure.add(listed);
    couldBe.set(listed, near.map((n) => n.held));
    for (const n of near) claims.set(n.held.id, (claims.get(n.held.id) ?? 0) + 1);
  }
  for (const [listed, near] of couldBe) {
    if (!unsure.has(listed) && claims.get(near[0]!.id) === 1) matched.set(listed.id, near[0]!);
    else unsure.add(listed);
  }
  return { matched, unsure: [...unsure].map((l) => l.name) };
}

// ─── the staff list ──────────────────────────────────────────────────────────

/** Someone on the staff, as the list writes them or as Rahat holds them; `kind` is the kind of account's key, and `admin` the school's admin, whom school:create makes. */
export type StaffMember = { id: string; name: string; email: string | null; phone: string | null; kind: string | null; leftOn: string | null; admin: boolean };

export const staffMember = (r: StaffRecord): StaffMember => ({ id: r.id, name: r.full_name, email: r.email ?? null, phone: r.phone ?? null, kind: r.kind, leftOn: r.left_on ?? null, admin: false });

/** Whether two people's phones are the same; null where one has none. */
const samePhone = (a: StaffMember, b: StaffMember) => (phoneKey(a.phone) !== null && phoneKey(b.phone) !== null ? phoneKey(a.phone) === phoneKey(b.phone) : null);

/** One email under two names: an email colleagues share (the office's) says nothing, and one that passed on to someone new is not the same person. */
function staffRenamed(listed: StaffMember, held: StaffMember, alone: boolean): Says {
  const phones = samePhone(listed, held);
  if (!alone) return "other";
  if (oneInTheOther(listed.name, held.name)) return phones === false ? "unsure" : "same";
  return phones === false ? "other" : "unsure";
}

/** Two people of one name: told apart by an email or a phone both have. */
function staffSays(listed: StaffMember, held: StaffMember): Says {
  const phones = samePhone(listed, held);
  if (phones === true) return "same";
  // Their emails differ here, or one of them has none: the same email was matched before any name.
  const otherEmails = emailKey(listed.email) !== null && emailKey(held.email) !== null;
  if (otherEmails) return phones === false ? "other" : "unsure";
  return phones === false ? "unsure" : "same";
}

export type StaffToLoad =
  | { ok: false; why: string }
  | {
      ok: true;
      records: StaffRecord[];
      /** Who on the list the school already has: the list's record → the person in Rahat. */
      there: Map<string, string>;
      notes: string[];
    };

/**
 * The people of a staff list the school does not have yet. `loaded` is whom
 * this same reading loaded before, `kindName` a kind of account's name in the
 * school.
 */
export function staffToLoad(records: readonly StaffRecord[], inRahat: readonly StaffMember[], loaded: ReadonlyMap<string, string>, today: string, kindName: (key: string) => string): StaffToLoad {
  const list = records.map(staffMember);
  const before = new Map(list.flatMap((l) => (loaded.has(l.id) ? [[l.id, loaded.get(l.id)!] as const] : [])));
  const mine = new Set(before.values());
  const { matched, unsure } = matchUp(
    list.filter((l) => !before.has(l.id)),
    inRahat.filter((h) => !mine.has(h.id)),
    (one) => emailKey(one.email),
    staffRenamed,
    staffSays,
  );
  if (unsure.length > 0) return { ok: false, why: LIST_WORDS.unsureStaff(unsure) };
  const there = new Map([...before, ...[...matched].map(([id, held]) => [id, held.id] as const)]);
  const byId = new Map(inRahat.map((h) => [h.id, h]));
  const differs: string[] = [];
  for (const l of list) {
    const held = byId.get(there.get(l.id) ?? "");
    // The loader writes a last day only once it has come, and nobody already there is changed: the admin gives the day, as for anyone who leaves.
    if (l.leftOn !== null && (held ? held.leftOn === null : l.leftOn > today)) differs.push(LIST_WORDS.lastDay(held?.name ?? l.name, dayInWords(l.leftOn) ?? l.leftOn));
    if (!held) continue;
    if (nameKey(held.name) !== nameKey(l.name)) differs.push(LIST_WORDS.otherName(l.name, held.name, "email"));
    if (held.leftOn !== null && held.leftOn < today && (l.leftOn === null || l.leftOn >= today)) differs.push(LIST_WORDS.left(held.name));
    if (l.kind !== null && held.kind !== null && held.kind !== l.kind) differs.push(LIST_WORDS.otherKind(held.name, kindName(held.kind), kindName(l.kind)));
  }
  return {
    ok: true,
    records: records.filter((r) => !there.has(r.id)),
    there,
    notes: [...(there.size > 0 ? [LIST_WORDS.already("staff list", there.size, "staff")] : []), ...cutNotes(differs)],
  };
}

const NOTES_SHOWN = 20;
const cutNotes = (all: readonly string[]) => (all.length <= NOTES_SHOWN ? [...all] : [...all.slice(0, NOTES_SHOWN), LIST_WORDS.moreLike(all.length - NOTES_SHOWN)]);

// ─── the student list ────────────────────────────────────────────────────────

export type SessionRecord = { id: string; name: string; starts_on: string; ends_on: string };

/** A student list's records, as the import format's files hold them. */
export type StudentRecords = {
  session: SessionRecord;
  classes: ClassRecord[];
  sections: SectionRecord[];
  children: ChildRecord[];
  places: PlaceRecord[];
  guardians: GuardianRecord[];
  guardian_links: GuardianLinkRecord[];
};

export type SessionHeld = { id: string; name: string; startsOn: string; endsOn: string };

/** The school's own session a list is for: by its name, else by its days; null where the school has none yet. */
export function sessionHeld(list: SessionRecord, held: readonly SessionHeld[]): { ok: true; id: string | null } | { ok: false; why: string } {
  const sameDays = (s: SessionHeld) => s.startsOn === list.starts_on && s.endsOn === list.ends_on;
  const named = held.find((s) => nameKey(s.name) === nameKey(list.name));
  if (named && !sameDays(named)) return { ok: false, why: LIST_WORDS.sessionDays(named.name, rangeInWords(list.starts_on, list.ends_on), rangeInWords(named.startsOn, named.endsOn)) };
  return { ok: true, id: (named ?? held.find(sameDays))?.id ?? null };
}

export type ClassHeld = { id: string; name: string; shortName: string; level: number | null };
export type SectionHeld = { id: string; classId: string; name: string | null };

/**
 * The school's own Class for each of a list's: by its name, else its short
 * name, else its level where one Class on each side has it ("Class VIII" on
 * the list is the school's "Class 8").
 */
export function classesHeld(list: readonly ClassRecord[], held: readonly ClassHeld[]): Map<string, string> {
  const ids = new Map<string, string>();
  const taken = new Set<string>();
  const only = <T>(all: readonly T[]) => (all.length === 1 ? all[0] : undefined);
  const ways: ((c: ClassRecord) => ClassHeld | undefined)[] = [
    (c) => held.find((h) => nameKey(h.name) === nameKey(c.name)),
    (c) => held.find((h) => nameKey(h.shortName) === nameKey(c.short_name)),
    (c) => (c.level !== null && list.filter((l) => l.level === c.level).length === 1 ? only(held.filter((h) => h.level === c.level)) : undefined),
  ];
  for (const way of ways) {
    for (const c of list) {
      const hit = ids.has(c.id) ? undefined : way(c);
      if (!hit || taken.has(hit.id)) continue;
      ids.set(c.id, hit.id);
      taken.add(hit.id);
    }
  }
  return ids;
}

/**
 * The school's Classes in order once a list has added some: its own stay in
 * the order they are in, and each new one goes where Classes & Sections would
 * suggest (Class VI after Class IV, before Class VIII).
 */
export function orderWithAdded(now: readonly ClassHeld[], before: ReadonlySet<string>): string[] {
  let order = now.filter((c) => before.has(c.id));
  for (const added of now.filter((c) => !before.has(c.id))) {
    const ids = orderWithNew(order.map((c) => c.id), added.id, suggestedPlacement(order, added.level))!;
    order = ids.map((id) => (id === added.id ? added : order.find((c) => c.id === id)!));
  }
  return order.map((c) => c.id);
}

/** A child, as the list writes them or as Rahat holds them: `number` is the admission number as Rahat compares it, `section` their Section in Rahat this session. */
export type Child = { id: string; name: string; number: string | null; bornOn: string | null; section: string | null };
export type ChildHeld = Child & {
  /** Their open admission; null once they have left. */
  admission: { id: string; admittedOn: string } | null;
};
export type ParentHeld = { id: string; name: string; phone: string | null; email: string | null };

/** One admission number under two names: the same child only where the names or the dates of birth agree. A number is one child's, so anything else is asked. */
function childRenamed(listed: Child, held: Child, alone: boolean): Says {
  const births = listed.bornOn !== null && held.bornOn !== null ? listed.bornOn === held.bornOn : null;
  return alone && births !== false && (births === true || oneInTheOther(listed.name, held.name)) ? "same" : "unsure";
}

/** Two children of one name: told apart by a date of birth both have, else by their Section. */
function childSays(listed: Child, held: Child): Says {
  if (listed.bornOn !== null && held.bornOn !== null) return listed.bornOn === held.bornOn ? "same" : "other";
  const sameSection = listed.section !== null && listed.section === held.section;
  // Their numbers differ here, or one of them has none: the same number was matched before any name.
  if (listed.number !== null && held.number !== null) return sameSection ? "unsure" : "other";
  return sameSection ? "same" : "unsure";
}

/** What the school holds that a student list is set against. `children` and `sections` are of the list's own session. */
export type SchoolHeld = { session: string | null; classes: ClassHeld[]; sections: SectionHeld[]; children: ChildHeld[]; parents: ParentHeld[] };

export type StudentsToLoad =
  | { ok: false; why: string }
  | {
      ok: true;
      /** The import format's records to load, by kind; empty where the list adds nothing. */
      records: Record<string, unknown[]>;
      /** The list's records the school already has, by kind, as the rows they are in Rahat. */
      known: Record<string, Map<string, string>>;
      /** Each child on the list who is in Rahat already → their row there. */
      there: Map<string, string>;
      notes: string[];
    };

/**
 * The records of a student list to load: the children the school does not
 * have, with their parents and their places, the place of a child it has who
 * has none this session, and the Classes and Sections those are in. A child
 * who joins after today waits for a later day, whole. `numbers` is each
 * listed child's admission number as Rahat compares it, `loaded` and
 * `parentsLoaded` whom this same reading loaded before.
 */
export function studentsToLoad(list: StudentRecords, held: SchoolHeld, numbers: ReadonlyMap<string, string>, loaded: ReadonlyMap<string, string>, parentsLoaded: ReadonlyMap<string, string>, today: string): StudentsToLoad {
  const classIds = classesHeld(list.classes, held.classes);
  const heldSection = new Map(held.sections.map((s) => [`${s.classId}|${nameKey(s.name ?? "")}`, s.id]));
  const sectionIds = new Map<string, string>();
  for (const s of list.sections) {
    const id = heldSection.get(`${classIds.get(s.class) ?? ""}|${nameKey(s.name ?? "")}`);
    if (id !== undefined) sectionIds.set(s.id, id);
  }
  const placeOf = new Map(list.places.map((p) => [p.child, p]));
  const classOfSection = new Map(list.sections.map((s) => [s.id, s.class]));
  const listed: Child[] = list.children.map((c) => ({
    id: c.id,
    name: c.full_name,
    number: numbers.get(c.id) ?? null,
    bornOn: c.date_of_birth ?? null,
    section: sectionIds.get(placeOf.get(c.id)?.section ?? "") ?? null,
  }));
  const before = new Map(listed.flatMap((c) => (loaded.has(c.id) ? [[c.id, loaded.get(c.id)!] as const] : [])));
  const mine = new Set(before.values());
  const { matched, unsure } = matchUp<Child>(
    listed.filter((c) => !before.has(c.id)),
    held.children.filter((h) => !mine.has(h.id)),
    (c) => c.number,
    childRenamed,
    childSays,
  );
  if (unsure.length > 0) return { ok: false, why: LIST_WORDS.unsureChildren(unsure) };
  const there = new Map([...before, ...[...matched].map(([id, h]) => [id, h.id] as const)]);
  const byId = new Map(held.children.map((h) => [h.id, h]));

  // How a Section reads: the school's own words for it where it has the Class, else the list's.
  const classLabel = new Map(list.classes.map((c) => [c.id, held.classes.find((h) => h.id === classIds.get(c.id)) ?? { name: c.name, shortName: c.short_name }]));
  const listLabel = new Map(list.sections.map((s) => [s.id, sectionLabel(classLabel.get(s.class)!, s.name)]));
  const heldLabel = new Map(held.sections.map((s) => [s.id, sectionLabel(held.classes.find((c) => c.id === s.classId)!, s.name)]));

  const differs: string[] = [];
  const waiting: string[] = [];
  const children: ChildRecord[] = [];
  const places: PlaceRecord[] = [];
  const fresh = new Set<string>();
  const known: Record<string, Map<string, string>> = { sessions: new Map(), classes: classIds, sections: sectionIds, children: new Map(), admissions: new Map(), guardians: new Map() };
  if (held.session !== null) known.sessions!.set(list.session.id, held.session);
  for (const [i, c] of list.children.entries()) {
    const me = listed[i]!;
    const place = placeOf.get(c.id)!;
    const child = byId.get(there.get(c.id) ?? "");
    if (child) {
      if (nameKey(child.name) !== nameKey(c.full_name)) differs.push(LIST_WORDS.otherName(c.full_name, child.name, "admission number"));
      if (child.number !== null && me.number !== null && child.number !== me.number) differs.push(LIST_WORDS.otherNumber(child.name, child.number, me.number));
      if (child.section !== null) {
        if (child.section !== me.section) differs.push(LIST_WORDS.section(child.name, heldLabel.get(child.section)!, listLabel.get(place.section)!));
        if (child.admission === null) differs.push(LIST_WORDS.left(child.name));
        continue;
      }
      if (child.admission === null) {
        differs.push(LIST_WORDS.left(child.name));
        continue;
      }
    }
    // A place starts no sooner than the admission it belongs to.
    const from = child?.admission && child.admission.admittedOn > place.from ? child.admission.admittedOn : place.from;
    if (from > today || (!child && c.admitted_on > today)) {
      const day = from > c.admitted_on ? from : c.admitted_on;
      waiting.push(`${c.full_name} (${dayInWords(day) ?? day})`);
      continue;
    }
    if (child) {
      known.children!.set(c.id, child.id);
      known.admissions!.set(c.id, child.admission!.id);
    } else {
      fresh.add(c.id);
    }
    // The Class a child already in Rahat first joined is on their own record: only the Class of their place is needed here.
    children.push(child ? { ...c, class_on_admission: classOfSection.get(place.section)! } : c);
    places.push({ ...place, from });
  }

  const links = list.guardian_links.filter((l) => fresh.has(l.child));
  const linked = new Set(links.map((l) => l.guardian));
  const guardians = list.guardians.filter((g) => linked.has(g.id));
  const again = knownParents(list.guardians, guardians.filter((g) => !parentsLoaded.has(g.id)), held.parents, known.guardians!);

  const usedSections = new Set(places.map((p) => p.section));
  const sections = list.sections.filter((s) => usedSections.has(s.id));
  const usedClasses = new Set([...sections.map((s) => s.class), ...children.map((c) => c.class_on_admission)]);
  const usedClassRecords = list.classes.filter((c) => usedClasses.has(c.id));
  return {
    ok: true,
    records: children.length === 0 ? {} : { sessions: [list.session], classes: usedClassRecords, sections, children, places, guardians, guardian_links: links },
    known,
    there,
    notes: [
      ...(there.size > 0 ? [LIST_WORDS.already("student list", there.size, "children")] : []),
      ...cutNotes(differs),
      ...(again.length > 0 ? [LIST_WORDS.parentAgain(again)] : []),
      ...(waiting.length > 0 ? [LIST_WORDS.waiting("student list", waiting)] : []),
    ],
  };
}

/**
 * Each new child's parent whom the school already has (a brother's or
 * sister's, lib/admissions/known-parents.ts) gets the child, not a second
 * record; they still confirm it themselves. The student list's reader sets
 * the rule: the same name and a phone or an email that people of no other
 * name carry, on the list or in Rahat, and never where the other of the two
 * differs. Gives the names that may be a parent the school has and are not
 * settled so, for the team to look at: a wrong join would show one family
 * another's child.
 */
function knownParents(all: readonly GuardianRecord[], fresh: readonly GuardianRecord[], held: readonly ParentHeld[], known: Map<string, string>): string[] {
  type Contacts = { email: string | null; phone: string | null };
  const of = (p: { email?: string | null; phone?: string | null }): Contacts => ({ email: emailKey(p.email), phone: phoneKey(p.phone) });
  const names = new Map<string, Set<string>>();
  for (const p of [...all.map((g) => ({ name: g.full_name, ...of(g) })), ...held.map((h) => ({ name: h.name, ...of(h) }))]) {
    for (const contact of [p.email, p.phone]) if (contact !== null) names.set(contact, (names.get(contact) ?? new Set()).add(nameKey(p.name)));
  }
  const near = new Map<GuardianRecord, ParentHeld[]>();
  const claims = new Map<string, number>();
  for (const g of fresh) {
    const mine = of(g);
    let could = false;
    const are: ParentHeld[] = [];
    for (const h of held) {
      if (nameKey(h.name) !== nameKey(g.full_name)) continue;
      const theirs = of(h);
      const shared = (["email", "phone"] as const).filter((what) => mine[what] !== null && mine[what] === theirs[what]);
      if (shared.length === 0) continue;
      could = true;
      const differs = (["email", "phone"] as const).some((what) => mine[what] !== null && theirs[what] !== null && mine[what] !== theirs[what]);
      if (!differs && shared.some((what) => names.get(mine[what]!)!.size === 1)) are.push(h);
    }
    if (!could) continue;
    near.set(g, are);
    for (const h of are) claims.set(h.id, (claims.get(h.id) ?? 0) + 1);
  }
  const unsettled: string[] = [];
  for (const [g, are] of near) {
    if (are.length === 1 && claims.get(are[0]!.id) === 1) known.set(g.id, are[0]!.id);
    else unsettled.push(g.full_name);
  }
  return unsettled;
}

// ─── what went in ────────────────────────────────────────────────────────────

/** How many records of each kind a list added, as the loader counts them. */
export type Added = Partial<Record<"staff" | "sessions" | "classes" | "sections" | "children" | "places" | "guardians", number>>;

/** One line for what a list added; null where it added nothing. */
export function addedLine(list: ListName, added: Added, session: string | null): string | null {
  const placed = (added.places ?? 0) - (added.children ?? 0);
  const parts = [
    added.staff ? people(added.staff, "staff") : null,
    added.sessions ? `the session ${session}` : null,
    added.classes ? many(added.classes, "Class", "Classes") : null,
    added.sections ? many(added.sections, "Section", "Sections") : null,
    added.children ? people(added.children, "children") : null,
    added.guardians ? many(added.guardians, "parent", "parents") : null,
    placed > 0 ? `a place in a Section for ${many(placed, "child", "children")} already in Rahat` : null,
  ].filter((p) => p !== null);
  return parts.length === 0 ? null : `Added from the ${list}: ${names(parts)}`;
}
