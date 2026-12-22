/**
 * Which records of a school's staff list and student list go into Rahat when
 * its week-two plan is applied (docs/adapting-plan.md, section 5.5). The
 * lists are loaded by the loader's import code (./apply-lists-db.ts); this
 * decides, before that, who on them the school already has.
 *
 * NOBODY TWICE. A school may already hold some of its people: the admin put
 * the principal in, or an earlier version of the plan loaded an older list.
 * Someone is the same person by their name and an email or an admission
 * number, or by one of them where nothing else speaks against it. Whoever is
 * already there is left exactly as they are, and what the list says
 * differently is told to the Rahat team, never written over the school's own
 * record. Where Rahat cannot tell, it does not guess: nothing is applied and
 * the names are given.
 *
 * NO MODEL. Pure: no database, no file.
 */

import { orderWithNew, suggestedPlacement } from "@/app/[school]/admin/classes/helpers";
import { dayInWords, rangeInWords } from "@/lib/school/dates";
import { sectionLabel } from "@/lib/school/labels";
import type { StaffRecord } from "./staff-list";
import { classKey, plainClass, wordsKey, type ChildRecord, type ClassRecord, type GuardianLinkRecord, type GuardianRecord, type PlaceRecord, type SectionRecord } from "./student-list";

/** The two lists, as the Rahat team reads their names. */
export type ListName = "staff list" | "student list";

const NAMES_SHOWN = 10;
/** Names in one line, a long list cut with how many more there are. */
export function names(all: readonly string[]): string {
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
  sessionDays: (what: "student list" | "year planner", name: string, list: string, inRahat: string) =>
    `The ${what} is for ${name}, ${list}, and in Rahat ${name} is ${inRahat}. Nothing was applied: correct the days in one of them first.`,
  unsureStaff: (who: readonly string[]) =>
    `Rahat cannot tell whether ${names(who)} on the staff list ${who.length === 1 ? "is" : "are"} already on the school's staff or someone else with the same name or email, so nothing was applied. For one person, write the same name and the same email or phone on the list and on their account; for two, give each an email and a phone of their own. Then read the list again and make a new version of the plan.`,
  unsureChildren: (who: readonly string[]) =>
    `Rahat cannot tell whether ${names(who)} on the student list ${who.length === 1 ? "is" : "are"} already in the school or someone else with the same name or admission number, so nothing was applied. For one child, write the same name and the same admission number or date of birth on the list and on their record; for two, give each a number and a date of birth of their own. Then read the list again and make a new version of the plan.`,
  unsureClasses: (all: readonly { onList: string; inRahat: readonly string[] }[]) =>
    `Rahat cannot tell whether ${names(all.map((c) => `${c.onList} on the student list is the school's ${names(c.inRahat)}`))}, so nothing was applied. If they are one Class, give it the same name in both; if they are not, add the list's Class in Classes & Sections. Then apply the plan again.`,
  // What the Rahat team should know once it is applied.
  already: (list: ListName, n: number, who: "staff" | "children") => `${people(n, who)} on the ${list} ${n === 1 ? "was" : "were"} already in Rahat, and ${n === 1 ? "is" : "are"} left as they are.`,
  otherName: (onList: string, inRahat: string, by: "email" | "admission number" | null) =>
    `${onList} on the list is ${inRahat} in Rahat: ${by === null ? "the plan brought them in before" : `they have the same ${by}`}.`,
  otherPhone: (name: string) => `${name}'s phone on the staff list is not the one in Rahat.`,
  otherBirth: (name: string) => `${name}'s date of birth on the student list is not the one in Rahat.`,
  otherKind: (name: string, inRahat: string, onList: string) => `${name} is ${inRahat} in Rahat and ${onList} on the staff list.`,
  otherNumber: (name: string, inRahat: string, onList: string) => `${name} has the admission number ${inRahat} in Rahat and ${onList} on the student list.`,
  section: (name: string, inRahat: string, onList: string) => `${name} is in ${inRahat} in Rahat and in ${onList} on the student list.`,
  lastDay: (name: string, day: string) => `${name}'s last day on the staff list, ${day}, is not in Rahat: the admin gives it on their account.`,
  parentAgain: (who: readonly string[]) =>
    `${names(who)}, ${who.length === 1 ? "a parent" : "parents"} on the student list, may be the ${who.length === 1 ? "parent" : "parents"} of the same name already in Rahat. Their phone or email does not settle it, so ${who.length === 1 ? "the new child has a parent record" : "the new children have parent records"} of their own.`,
  notCurrent: (list: string, current: string) => `The student list is for ${list}, and the school's current session in Rahat is ${current}, so the count leaves the list's children out.`,
  noParent: (who: readonly string[]) =>
    `${names(who)} ${who.length === 1 ? "is" : "are"} already in Rahat with no parent there, and the student list gives one. The plan leaves ${who.length === 1 ? "that child" : "those children"} as they are, so the family is still to be added.`,
  left: (name: string) => `${name} is on the list, and has left the school in Rahat.`,
  leaves: (name: string, day: string) => `${name} is on the list, and leaves the school on ${day} in Rahat.`,
  removed: (list: ListName, who: readonly string[]) =>
    `${names(who)} on the ${list} came in with the plan before and ${who.length === 1 ? "has" : "have"} been taken out of Rahat since, so the plan does not add them again.`,
  maybeRemoved: (list: ListName, who: readonly string[]) =>
    `${names(who)} on the ${list} may be ${who.length === 1 ? "someone" : "people"} the plan brought in before and the school has taken out of Rahat since, so the plan does not add them. If they are someone else, the admin adds them.`,
  moreLike: (n: number) => `${many(n, "more difference", "more differences")} like these.`,
  waiting: (list: ListName, who: readonly string[]) =>
    `${names(who)} on the ${list} ${who.length === 1 ? "joins" : "join"} later and ${who.length === 1 ? "is" : "are"} not in Rahat yet: put the plan back and apply it again on that day.`,
  placeWaits: (session: string, who: readonly string[]) =>
    `${names(who)} on the student list ${who.length === 1 ? "is" : "are"} already in Rahat, and only the place in ${session} waits: put the plan back and apply it again on that day.`,
  didNotFit: (list: ListName, rows: readonly number[]) => `${many(rows.length, "row", "rows")} of the ${list} did not fit and ${rows.length === 1 ? "is" : "are"} not in Rahat: ${rows.length === 1 ? "row" : "rows"} ${names(rows.map(String))}.`,
  cutShort: (list: ListName) => `The ${list} is longer than Rahat reads in one go: the rows after that are not in Rahat.`,
  byHand: (what: readonly string[]) => `Still to set up by hand from the school's documents: ${names(what)}.`,
  // Why a put back leaves them.
  stay: "the staff and children a plan loads stay, marked as loaded by the plan",
} as const;

/** How a person's, a Class's or a Section's name is compared: as the student list's reader does, its words whatever their case, spaces, full stops or hyphens. */
export const nameKey = wordsKey;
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

/** How two people of one kind (staff, or children) are told apart. */
type Rules<T> = {
  /** What an email or an admission number is compared by. */
  key: (one: T) => string | null;
  /** A key is one person's only (an admission number), so the same name with it is the same person; an email may be shared. */
  keyIsOnes: boolean;
  /** Whether something beside the name and the key agrees too. */
  agrees: (listed: T, held: T) => boolean;
  /** The same key under another name. `alone`: nobody else on either side carries the key, and neither name is anyone else's on the other side. */
  renamed: (listed: T, held: T, alone: boolean) => Says;
  /** The same name, where the key has not settled it. */
  says: (listed: T, held: T) => Says;
};

/**
 * Who on a list is whom in Rahat. By their name and the key both carry (an
 * email, an admission number) first: where something else agrees as well,
 * then where the key is theirs alone. Next by the key under another name,
 * where `renamed` says so; then by name, where exactly one person could be
 * them and nobody else on the list could be that person. Whoever is left
 * "unsure" stops the applying. `before` is who is settled already: nobody
 * is matched to them, and they still count among those who share a key.
 */
export function matchUp<T extends { id: string; name: string }>(
  onList: readonly T[],
  inRahat: readonly T[],
  before: ReadonlyMap<string, string>,
  { key, keyIsOnes, agrees, renamed, says }: Rules<T>,
): { matched: Map<string, T>; unsure: T[] } {
  const matched = new Map<string, T>();
  const taken = new Set<string>(before.values());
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
  const open = () => onList.filter((l) => !before.has(l.id) && !matched.has(l.id) && !unsure.has(l));
  const [listKeys, heldKeys] = [group(onList, key), group(inRahat, key)];
  const carriers = (listed: T) => heldKeys.get(key(listed) ?? "") ?? [];
  const theirsAlone = (listed: T) => carriers(listed).length === 1 && listKeys.get(key(listed)!)!.length === 1;
  for (const sure of [agrees, (listed: T) => keyIsOnes || theirsAlone(listed)]) {
    for (const listed of open()) {
      const held = carriers(listed).find((h) => !taken.has(h.id) && nameKey(h.name) === nameKey(listed.name) && sure(listed, h));
      if (held) match(listed, held);
    }
  }
  const [listNames, heldNames] = [onList, inRahat].map((all) => new Set(all.map((one) => nameKey(one.name))));
  for (const listed of open()) {
    const held = carriers(listed).find((h) => !taken.has(h.id));
    if (!held) continue;
    const is = renamed(listed, held, theirsAlone(listed) && !listNames!.has(nameKey(held.name)) && !heldNames!.has(nameKey(listed.name)));
    if (is === "same") match(listed, held);
    if (is === "unsure") unsure.add(listed);
  }
  const byName = group(
    inRahat.filter((h) => !taken.has(h.id)),
    (h) => nameKey(h.name),
  );
  const couldBe = new Map<T, T[]>();
  const claims = new Map<string, number>();
  for (const listed of open()) {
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
  return { matched, unsure: [...unsure] };
}

/**
 * Whom this same reading loaded before and the school still has: the list's
 * record → the row in Rahat. Someone it loaded who has been taken out since
 * is not there (`gone`), and is looked for again like anyone else.
 */
function loadedBefore(ids: readonly string[], loaded: ReadonlyMap<string, string>, inRahat: ReadonlyMap<string, unknown>): { before: Map<string, string>; gone: Set<string> } {
  const before = new Map<string, string>();
  const gone = new Set<string>();
  for (const id of ids) {
    const row = loaded.get(id);
    if (row === undefined) continue;
    if (inRahat.has(row)) before.set(id, row);
    else gone.add(id);
  }
  return { before, gone };
}

/**
 * Who on a list the school has taken out of Rahat since a plan's list brought
 * them in, and does not have now (`there` says whom it has). This same
 * reading knows its own by its records (`gone`); whom another list of the
 * plan brought in (`takenOut`, as that list writes them) is known as anyone
 * is, because a person two lists name was loaded by one of them only.
 * Neither list adds them again: `removed` for those it knows, `maybe` for
 * those it cannot tell from someone else, who stop nothing.
 */
function takenOutSince<T extends { id: string; name: string }>(
  list: readonly T[],
  there: ReadonlyMap<string, string>,
  gone: ReadonlySet<string>,
  loaded: ReadonlyMap<string, string>,
  takenOut: readonly T[],
  rules: Rules<T>,
): { removed: Map<string, string>; maybe: Set<string> } {
  const own = list.filter((l) => gone.has(l.id) && !there.has(l.id)).map((l) => [l.id, loaded.get(l.id)!] as const);
  const { matched, unsure } = matchUp(list, takenOut, new Map([...there, ...own]), rules);
  return { removed: new Map([...own, ...[...matched].map(([id, was]) => [id, was.id] as const)]), maybe: new Set(unsure.map((l) => l.id)) };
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
  // The same email here is one that others carry too, so it says nothing.
  const otherEmails = emailKey(listed.email) !== null && emailKey(held.email) !== null && emailKey(listed.email) !== emailKey(held.email);
  if (otherEmails) return phones === false ? "other" : "unsure";
  return phones === false ? "unsure" : "same";
}

const staffRules: Rules<StaffMember> = {
  key: (one) => emailKey(one.email),
  keyIsOnes: false,
  agrees: (l, h) => samePhone(l, h) === true,
  renamed: staffRenamed,
  says: staffSays,
};

export type StaffToLoad =
  | { ok: false; why: string }
  | {
      ok: true;
      records: StaffRecord[];
      /** Who on the list the school already has: the list's record → the person in Rahat. */
      there: Map<string, string>;
      /** Who on it the school has taken out since a list of the plan brought them in: the list's record → who they were in Rahat. */
      removed: Map<string, string>;
      notes: string[];
    };

/**
 * The people of a staff list the school does not have yet. `loaded` is whom
 * this same reading loaded before, `takenOut` whom the plan's other staff
 * lists loaded and the school has taken out since, `kindName` a kind of
 * account's name in the school.
 */
export function staffToLoad(
  records: readonly StaffRecord[],
  inRahat: readonly StaffMember[],
  loaded: ReadonlyMap<string, string>,
  takenOut: readonly StaffMember[],
  today: string,
  kindName: (key: string) => string,
): StaffToLoad {
  const list = records.map(staffMember);
  const byId = new Map(inRahat.map((h) => [h.id, h]));
  const { before, gone } = loadedBefore(list.map((l) => l.id), loaded, byId);
  const { matched, unsure } = matchUp(list, inRahat, before, staffRules);
  if (unsure.length > 0) return { ok: false, why: LIST_WORDS.unsureStaff(unsure.map((l) => l.name)) };
  const there = new Map([...before, ...[...matched].map(([id, held]) => [id, held.id] as const)]);
  const { removed, maybe } = takenOutSince(list, there, gone, loaded, takenOut, staffRules);
  const namesOf = (who: { has: (id: string) => boolean }) => list.filter((l) => who.has(l.id)).map((l) => l.name);
  const differs: string[] = [];
  for (const l of list) {
    if (removed.has(l.id) || maybe.has(l.id)) continue;
    const held = byId.get(there.get(l.id) ?? "");
    // The loader writes a last day only once it has come, and nobody already there is changed: the admin gives the day, as for anyone who leaves.
    if (l.leftOn !== null && (held ? held.leftOn === null : l.leftOn > today)) differs.push(LIST_WORDS.lastDay(held?.name ?? l.name, dayInWords(l.leftOn) ?? l.leftOn));
    if (!held) continue;
    if (nameKey(held.name) !== nameKey(l.name)) differs.push(LIST_WORDS.otherName(l.name, held.name, before.has(l.id) ? null : "email"));
    if (samePhone(l, held) === false) differs.push(LIST_WORDS.otherPhone(held.name));
    if (held.leftOn !== null && held.leftOn < today && (l.leftOn === null || l.leftOn >= today)) differs.push(LIST_WORDS.left(held.name));
    if (l.kind !== null && held.kind !== null && held.kind !== l.kind) differs.push(LIST_WORDS.otherKind(held.name, kindName(held.kind), kindName(l.kind)));
  }
  return {
    ok: true,
    records: records.filter((r) => !there.has(r.id) && !removed.has(r.id) && !maybe.has(r.id)),
    there,
    removed,
    notes: [
      ...(there.size > 0 ? [LIST_WORDS.already("staff list", there.size, "staff")] : []),
      ...(removed.size > 0 ? [LIST_WORDS.removed("staff list", namesOf(removed))] : []),
      ...(maybe.size > 0 ? [LIST_WORDS.maybeRemoved("staff list", namesOf(maybe))] : []),
      ...cutNotes(differs),
    ],
  };
}

const NOTES_SHOWN = 20;
const cutNotes = (all: readonly string[]) => (all.length <= NOTES_SHOWN ? [...all] : [...all.slice(0, NOTES_SHOWN), LIST_WORDS.moreLike(all.length - NOTES_SHOWN)]);

// ─── the student list ────────────────────────────────────────────────────────

export type SessionRecord = { id: string; name: string; starts_on: string; ends_on: string };

/** A student list's records, as the import format's files hold them, and the phones and emails on it that nobody is known by (./student-list.ts). */
export type StudentRecords = {
  session: SessionRecord;
  classes: ClassRecord[];
  sections: SectionRecord[];
  children: ChildRecord[];
  places: PlaceRecord[];
  guardians: GuardianRecord[];
  guardian_links: GuardianLinkRecord[];
  sharedContacts: string[];
};

export type SessionHeld = { id: string; name: string; startsOn: string; endsOn: string };

/** The school's own session a list or a year planner is for: by its name, else by its days; null where the school has none yet. */
export function sessionHeld(list: SessionRecord, held: readonly SessionHeld[], what: "student list" | "year planner" = "student list"): { ok: true; id: string | null } | { ok: false; why: string } {
  const sameDays = (s: SessionHeld) => s.startsOn === list.starts_on && s.endsOn === list.ends_on;
  const named = held.find((s) => nameKey(s.name) === nameKey(list.name));
  if (named && !sameDays(named)) return { ok: false, why: LIST_WORDS.sessionDays(what, named.name, rangeInWords(list.starts_on, list.ends_on), rangeInWords(named.startsOn, named.endsOn)) };
  return { ok: true, id: (named ?? held.find(sameDays))?.id ?? null };
}

export type ClassHeld = { id: string; name: string; shortName: string; level: number | null };
export type SectionHeld = { id: string; classId: string; name: string | null };

/**
 * The school's own Class for each of a list's (`ids`): the one this same
 * reading loaded before, else by its name, else where both names are plain
 * names of one Class ("Class VIII" on the list is the school's "Class 8").
 * A year alone settles nothing: XI Commerce is not XI Science. So a Class
 * with none of these, where the school has one of the same year or short
 * name that is no other Class on the list, is not settled (`unsure`), and
 * children go into neither until someone says.
 */
export function classesHeld(list: readonly ClassRecord[], held: readonly ClassHeld[], loaded: ReadonlyMap<string, string>): { ids: Map<string, string>; unsure: Map<string, string[]> } {
  const { before: ids } = loadedBefore(list.map((c) => c.id), loaded, new Map(held.map((h) => [h.id, h])));
  const taken = new Set(ids.values());
  const free = (is: (h: ClassHeld) => boolean) => held.filter((h) => !taken.has(h.id) && is(h));
  const ways: ((c: ClassRecord) => (h: ClassHeld) => boolean)[] = [
    (c) => (h) => nameKey(h.name) === nameKey(c.name),
    (c) => (h) => classKey(h.name) === classKey(c.name),
    (c) => (h) => plainClass(c.name) !== null && plainClass(h.name) === plainClass(c.name),
  ];
  for (const way of ways) {
    for (const c of list) {
      if (ids.has(c.id)) continue;
      const hits = free(way(c));
      if (hits.length !== 1) continue;
      ids.set(c.id, hits[0]!.id);
      taken.add(hits[0]!.id);
    }
  }
  const unsure = new Map<string, string[]>();
  for (const c of list) {
    if (ids.has(c.id)) continue;
    // Two of the school's that read as this one settle nothing either.
    const near = free((h) => (c.level !== null && h.level === c.level) || nameKey(h.shortName) === nameKey(c.short_name) || ways.some((way) => way(c)(h)));
    if (near.length > 0) unsure.set(c.id, near.map((h) => h.name));
  }
  return { ids, unsure };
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
  /** Their open admission, up to and with the last day already recorded; null once they have left. */
  admission: { id: string; admittedOn: string; leftOn: string | null } | null;
  /** Whether Rahat has a parent of theirs. */
  hasParent: boolean;
};
/** A parent the school has. `email` is the one the school keeps on their record. */
export type ParentHeld = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  /** The email they sign in with; null for a parent who does not sign in. */
  signIn: { email: string | null } | null;
  /** The family changed the name or the phone on this record themselves. */
  changedByFamily: boolean;
};

/** A child as a list writes them, their Section aside. */
export const listedChild = (c: ChildRecord, numbers: ReadonlyMap<string, string>): Child => ({ id: c.id, name: c.full_name, number: numbers.get(c.id) ?? null, bornOn: c.date_of_birth ?? null, section: null });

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

const childRules: Rules<Child> = {
  key: (c) => c.number,
  keyIsOnes: true,
  agrees: (c, h) => c.bornOn !== null && c.bornOn === h.bornOn,
  renamed: childRenamed,
  says: childSays,
};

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
      /** Each child on the list whom the school has taken out since a list of the plan brought them in → the row they were. */
      removed: Map<string, string>;
      notes: string[];
    };

/** The rows a reading loaded an earlier time, by kind: the list's record → the row in Rahat. */
export type LoadedBefore = Readonly<Record<"children" | "guardians" | "classes" | "sections", ReadonlyMap<string, string>>>;

/** A place to load. One for a child whose last day is already recorded ends on it, as recording that day ends the place they have. */
type PlaceToLoad = PlaceRecord & { to?: string; ended_as?: "withdrawn" };

/**
 * The records of a student list to load: the children the school does not
 * have, with their parents and their places, the place of a child it has who
 * has none this session, and the Classes and Sections those are in. A child
 * who joins after today waits for a later day, whole. `numbers` is each
 * listed child's admission number as Rahat compares it, `loaded` what this
 * same reading loaded before, `takenOut` the children the plan's other
 * student lists loaded and the school has taken out since.
 */
export function studentsToLoad(
  list: StudentRecords,
  held: SchoolHeld,
  numbers: ReadonlyMap<string, string>,
  loaded: LoadedBefore,
  takenOut: readonly Child[],
  today: string,
): StudentsToLoad {
  const { ids: classIds, unsure: unsureClasses } = classesHeld(list.classes, held.classes, loaded.classes);
  const { before: sectionIds } = loadedBefore(list.sections.map((s) => s.id), loaded.sections, new Map(held.sections.map((s) => [s.id, s])));
  const heldSection = new Map(held.sections.map((s) => [`${s.classId}|${nameKey(s.name ?? "")}`, s.id]));
  for (const s of list.sections) {
    const id = heldSection.get(`${classIds.get(s.class) ?? ""}|${nameKey(s.name ?? "")}`);
    if (id !== undefined && !sectionIds.has(s.id)) sectionIds.set(s.id, id);
  }
  const placeOf = new Map(list.places.map((p) => [p.child, p]));
  const classOfSection = new Map(list.sections.map((s) => [s.id, s.class]));
  const listed = list.children.map((c) => ({ ...listedChild(c, numbers), section: sectionIds.get(placeOf.get(c.id)?.section ?? "") ?? null }));
  const byId = new Map(held.children.map((h) => [h.id, h]));
  const { before, gone } = loadedBefore(listed.map((c) => c.id), loaded.children, byId);
  const { matched, unsure } = matchUp<Child>(listed, held.children, before, childRules);
  const askClasses = (which: readonly ClassRecord[]): StudentsToLoad => ({
    ok: false,
    why: LIST_WORDS.unsureClasses(which.map((c) => ({ onList: c.name, inRahat: unsureClasses.get(c.id)! }))),
  });
  if (unsure.length > 0) {
    // A child may only be in doubt because their Class is.
    const theirs = list.classes.filter((c) => unsureClasses.has(c.id) && list.sections.some((s) => s.class === c.id));
    return theirs.length > 0 ? askClasses(theirs) : { ok: false, why: LIST_WORDS.unsureChildren(unsure.map((c) => c.name)) };
  }
  const there = new Map([...before, ...[...matched].map(([id, h]) => [id, h.id] as const)]);
  const { removed, maybe } = takenOutSince<Child>(listed, there, gone, loaded.children, takenOut, childRules);
  const namesOf = (who: { has: (id: string) => boolean }) => listed.filter((c) => who.has(c.id)).map((c) => c.name);

  // How a Section reads: the school's own words for it where it has the Class, else the list's.
  const classLabel = new Map(list.classes.map((c) => [c.id, held.classes.find((h) => h.id === classIds.get(c.id)) ?? { name: c.name, shortName: c.short_name }]));
  const listLabel = new Map(list.sections.map((s) => [s.id, sectionLabel(classLabel.get(s.class)!, s.name)]));
  const heldLabel = new Map(held.sections.map((s) => [s.id, sectionLabel(held.classes.find((c) => c.id === s.classId)!, s.name)]));

  const differs: string[] = [];
  const waiting: string[] = [];
  const placeWaits: string[] = [];
  const noParent: string[] = [];
  const children: ChildRecord[] = [];
  const places: PlaceToLoad[] = [];
  const fresh = new Set<string>();
  const withParent = new Set(list.guardian_links.map((l) => l.child));
  const known: Record<string, Map<string, string>> = { sessions: new Map(), classes: classIds, sections: sectionIds, children: new Map(), admissions: new Map(), guardians: new Map() };
  if (held.session !== null) known.sessions!.set(list.session.id, held.session);
  for (const [i, c] of list.children.entries()) {
    const me = listed[i]!;
    const place = placeOf.get(c.id)!;
    const child = byId.get(there.get(c.id) ?? "");
    if (removed.has(c.id) || maybe.has(c.id)) continue;
    const lastDay = child?.admission?.leftOn ?? null;
    if (child) {
      if (nameKey(child.name) !== nameKey(c.full_name)) differs.push(LIST_WORDS.otherName(c.full_name, child.name, before.has(c.id) ? null : "admission number"));
      if (child.bornOn !== null && me.bornOn !== null && child.bornOn !== me.bornOn) differs.push(LIST_WORDS.otherBirth(child.name));
      if (child.number !== null && me.number !== null && child.number !== me.number) differs.push(LIST_WORDS.otherNumber(child.name, child.number, me.number));
      if (child.section !== null && child.section !== me.section) differs.push(LIST_WORDS.section(child.name, heldLabel.get(child.section)!, listLabel.get(place.section)!));
      if (child.admission === null) differs.push(LIST_WORDS.left(child.name));
      if (lastDay !== null) differs.push(LIST_WORDS.leaves(child.name, dayInWords(lastDay) ?? lastDay));
      if (child.admission !== null && !child.hasParent && withParent.has(c.id)) noParent.push(child.name);
      if (child.section !== null || child.admission === null) continue;
    }
    // A place starts no sooner than the admission it belongs to, and nobody is given one after their last day.
    const from = child?.admission && child.admission.admittedOn > place.from ? child.admission.admittedOn : place.from;
    if (lastDay !== null && from > lastDay) continue;
    if (from > today || (!child && c.admitted_on > today)) {
      const day = from > c.admitted_on ? from : c.admitted_on;
      (child ? placeWaits : waiting).push(`${c.full_name} (${dayInWords(day) ?? day})`);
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
    const to = lastDay !== null && lastDay > list.session.ends_on ? list.session.ends_on : lastDay;
    // A child taken out since and entered again by hand is another child in Rahat: their place is not the one loaded before.
    places.push({ ...place, ...(gone.has(c.id) ? { id: `${place.id}/${child!.id}` } : {}), from, ...(to !== null ? { to, ended_as: "withdrawn" as const } : {}) });
  }

  const links = list.guardian_links.filter((l) => fresh.has(l.child));
  const linked = new Set(links.map((l) => l.guardian));
  const guardians = list.guardians.filter((g) => linked.has(g.id));
  const again = knownParents(list, guardians.filter((g) => !loaded.guardians.has(g.id)), held.parents, known.guardians!);

  const usedSections = new Set(places.map((p) => p.section));
  const sections = list.sections.filter((s) => usedSections.has(s.id));
  const usedClasses = new Set([...sections.map((s) => s.class), ...children.map((c) => c.class_on_admission)]);
  const usedClassRecords = list.classes.filter((c) => usedClasses.has(c.id));
  const unsettled = usedClassRecords.filter((c) => unsureClasses.has(c.id));
  if (unsettled.length > 0) return askClasses(unsettled);
  return {
    ok: true,
    records: children.length === 0 ? {} : { sessions: [list.session], classes: usedClassRecords, sections, children, places, guardians, guardian_links: links },
    known,
    there,
    removed,
    notes: [
      ...(there.size > 0 ? [LIST_WORDS.already("student list", there.size, "children")] : []),
      ...(removed.size > 0 ? [LIST_WORDS.removed("student list", namesOf(removed))] : []),
      ...(maybe.size > 0 ? [LIST_WORDS.maybeRemoved("student list", namesOf(maybe))] : []),
      ...cutNotes(differs),
      ...(noParent.length > 0 ? [LIST_WORDS.noParent(noParent)] : []),
      ...(again.length > 0 ? [LIST_WORDS.parentAgain(again)] : []),
      ...(placeWaits.length > 0 ? [LIST_WORDS.placeWaits(list.session.name, placeWaits)] : []),
      ...(waiting.length > 0 ? [LIST_WORDS.waiting("student list", waiting)] : []),
    ],
  };
}

/**
 * Each new child's parent whom the school already has (a brother's or
 * sister's, lib/admissions/known-parents.ts) gets the child, not a second
 * record; they still confirm it themselves. The student list's reader sets
 * the rule: the same name and a phone or an email that people of no other
 * name carry, on the list (a row that does not fit included) or in Rahat,
 * and never where the other of the two differs.
 *
 * A FAMILY'S OWN WORDS PROVE NOTHING. A parent who signs in may change the
 * name and the phone on their record, and on the record of the child's other
 * parent (family_change_detail()), to anyone's. So a parent who signs in is
 * known only by the very email they sign in with, and a record whose name or
 * phone a family changed only by the email the school keeps on it.
 *
 * Gives the names that may be a parent the school has and are not settled
 * so, for the team to look at: a wrong join would show one family another's
 * child.
 */
function knownParents(list: StudentRecords, fresh: readonly GuardianRecord[], held: readonly ParentHeld[], known: Map<string, string>): string[] {
  const kinds = ["email", "phone"] as const;
  const of = (p: { email?: string | null; phone?: string | null }) => ({ email: emailKey(p.email), phone: phoneKey(p.phone) });
  const names = new Map<string, Set<string>>();
  const carries = (name: string, contacts: readonly (string | null)[]) => {
    for (const contact of contacts) if (contact !== null) names.set(contact, (names.get(contact) ?? new Set()).add(nameKey(name)));
  };
  for (const g of list.guardians) carries(g.full_name, Object.values(of(g)));
  for (const h of held) carries(h.name, [...Object.values(of(h)), emailKey(h.signIn?.email)]);
  const nobodys = new Set(list.sharedContacts.map((contact) => (contact.includes("@") ? emailKey(contact) : phoneKey(contact))));
  const theirsAlone = (contact: string) => !nobodys.has(contact) && names.get(contact)!.size === 1;
  const near = new Map<GuardianRecord, ParentHeld[]>();
  const claims = new Map<string, number>();
  for (const g of fresh) {
    const mine = of(g);
    let could = false;
    const are: ParentHeld[] = [];
    for (const h of held) {
      if (nameKey(h.name) !== nameKey(g.full_name)) continue;
      const theirs = of(h);
      const proof = h.signIn === null ? theirs : { ...theirs, email: emailKey(h.signIn.email) };
      if (!kinds.some((what) => mine[what] !== null && (mine[what] === theirs[what] || mine[what] === proof[what]))) continue;
      could = true;
      const differs = kinds.some((what) => mine[what] !== null && proof[what] !== null && mine[what] !== proof[what]);
      const settles = kinds.some(
        (what) => mine[what] !== null && mine[what] === proof[what] && theirsAlone(mine[what]) && (what === "email" || (h.signIn === null && !h.changedByFamily)),
      );
      if (settles && !differs) are.push(h);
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
