/**
 * The admin's School set-up changes for kinds of account and one person's
 * abilities (the Rahat bar, pull request 14, School set-up part 2;
 * docs/staff-kinds.md, parts 3 to 6): a kind added with its ticks; a kind's
 * name, description, ticks or reach changed; one of Rahat's default kinds put
 * back to Rahat's ticks; a kind retired or used again; one person given an
 * ability beyond their kind, or one their kind gives taken away, from a day;
 * and an ability ended on its last day. Each is carried out by the Staff
 * page's own action once the admin presses Approve (./setup-kinds-run.ts).
 *
 * School set-up and managing staff are never on a kind's card: they stay the
 * Admin's whatever the admin asks (lib/permissions/catalogue.ts), and the
 * schema refuses them. The Admin kind is fixed, and a kind whose people never
 * sign in takes no ticks.
 *
 * Decision 2 of docs/rahat-bar.md: what cannot come back is said on the card
 * before the tap. A kind added is retired again by Undo unless someone was
 * put on it or it changed since (a kind is never deleted). A kind changed,
 * put back to Rahat's default, retired or used again is put back by Undo
 * unless it changed since. An ability is in force from its first day and is
 * kept with its dates, so giving, taking away and ending have no Undo; the
 * person's page ends a mistaken one instead.
 *
 * Pure, so the card in the browser draws and checks an edit with the rule
 * the server checks it with.
 */

import { z } from "zod";
import { formatDate } from "@/lib/dates";
import { PERMISSION_CODES, permission, permissionSentence, type KindReach } from "@/lib/permissions/catalogue";
import { DEPARTMENT_NAME_MAX } from "@/lib/school/departments";
import { DEFAULT_TERMS } from "@/lib/terms";
import { FIELD_LIMITS } from "@/lib/text-input";
import { andWords } from "./setup-teaching";
import type { ChangeField, ChangeSpec } from "./spec";

export const MAKE_KIND_TOOL = "make_kind";
export const CHANGE_KIND_TOOL = "change_kind";
export const RESET_KIND_TOOL = "reset_kind";
export const KIND_IN_USE_TOOL = "kind_in_use";
export const GIVE_ABILITY_TOOL = "give_ability";
export const END_ABILITY_TOOL = "end_ability";

const Id = z.guid();
const Day = z.iso.date();
const Name = (max: number) => z.string().trim().min(1).max(max);
const Person = Name(FIELD_LIMITS.fullName);
const KindName = Name(FIELD_LIMITS.kindName);
const KindDescription = Name(FIELD_LIMITS.kindDescription);
const Label = Name(60);

const cap = (line: string) => (line.length <= 300 ? line : `${line.slice(0, 299)}…`);

/** A code a kind may hold: in the catalogue, and never one of the Admin's own two. */
export function isKindCode(code: string): boolean {
  const p = permission(code);
  return p !== null && !("adminOnly" in p);
}
/** A code one person can be given or have taken away: a kind's code whose feature is built. */
export function isAbilityCode(code: string): boolean {
  const p = permission(code);
  return p !== null && !("adminOnly" in p) && !("notBuilt" in p);
}
/** Every code a kind may hold, in the catalogue's order: the ticks a kind's card shows. */
export const KIND_CODES: readonly string[] = PERMISSION_CODES.filter(isKindCode);
export const ABILITY_CODES: readonly string[] = PERMISSION_CODES.filter(isAbilityCode);

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
/** A code's sentence in words, without its full stop: "Take any Section's attendance". */
export function sentenceOf(code: string): string {
  const p = permission(code);
  return (p ? permissionSentence(p, DEFAULT_TERMS) : code).replace(/\.$/, "");
}
/** As a tick reads beside a box: the sentence, and "Not in Rahat yet." for a feature not built. */
function tickLabel(code: string): string {
  const p = permission(code);
  return p?.notBuilt ? `${sentenceOf(code)} (${lower(p.notBuilt.replace(/\.$/, ""))})` : sentenceOf(code);
}
/** What some codes let a person do, in one line: "take any Section's attendance; see any Section's attendance". */
export function canWords(codes: readonly string[]): string {
  return codes.map((c) => lower(sentenceOf(c))).join("; ");
}
/** Codes in the catalogue's order, once each, so two lists compare as one. */
export function inOrder(codes: readonly string[]): string[] {
  return KIND_CODES.filter((c) => codes.includes(c));
}

export const REACH_WORDS: Record<KindReach, string> = {
  school: "Its ticks reach every child in the school.",
  own: "Its ticks reach only the children in their care: their Class teacher's Section, the groups they teach and the Classes they are in charge of.",
};
/** A kind that can do nothing has no records to reach, so the card says only that. */
export const NOTHING_TICKED_LINE = "They can do nothing in Rahat until a box is ticked.";
/** Whose records a kind's ticks reach, said only when something is ticked. */
const reachLine = (reach: KindReach, codes: readonly string[]) => (codes.length > 0 ? REACH_WORDS[reach] : NOTHING_TICKED_LINE);
const REACH_OPTIONS = [
  { value: "school", label: "Every child in the school" },
  { value: "own", label: "Only the children in their care" },
] as const;

const Reach = z.enum(["school", "own"]);
const Tick = z.object({ code: z.string().refine(isKindCode, { message: "not a code a kind may hold" }), on: z.boolean() });
/** One box per code a kind may hold, in the catalogue's order. */
const Ticks = z
  .array(Tick)
  .min(1)
  .max(40)
  .refine((ts) => new Set(ts.map((t) => t.code)).size === ts.length, { message: "each code once" });
const Codes = z.array(z.string().refine(isKindCode)).max(40);

/** The ticks a card opens, one box for every code a kind may hold, ticked where the codes say. */
export function ticksFor(codes: readonly string[]): { code: string; on: boolean }[] {
  return KIND_CODES.map((code) => ({ code, on: codes.includes(code) }));
}
export const ticked = (ticks: readonly { code: string; on: boolean }[]) => inOrder(ticks.filter((t) => t.on).map((t) => t.code));

const tickFields = (ticks: readonly { code: string }[]): ChangeField[] => ticks.map((t, i) => ({ key: `ticks.${i}.on`, label: tickLabel(t.code), kind: "check" }));

const peopleLine = (holders: number) =>
  holders === 0 ? "Nobody is on it yet." : holders === 1 ? "The one person on it gets this at once." : `The ${holders} people on it get this at once.`;

// ── Kinds of account ──────────────────────────────────────────────────────

export const KindMake = z.object({ schoolId: Id, name: KindName, description: KindDescription, reach: Reach, ticks: Ticks });
export type KindMake = z.infer<typeof KindMake>;

export const makeKindChange: ChangeSpec<KindMake> = {
  tool: MAKE_KIND_TOOL,
  title: "Add a kind of account",
  schema: KindMake,
  lines: (k) => {
    const can = ticked(k.ticks);
    return [
      `${k.name} joins the school's kinds of account`,
      cap(`What they do: ${k.description}`),
      ...(can.length > 0 ? [cap(`They can: ${canWords(can)}.`), REACH_WORDS[k.reach]] : [NOTHING_TICKED_LINE]),
      "Staff can then be put on it.",
    ];
  },
  fields: (k) => [
    { key: "name", label: "Name", kind: "text" },
    { key: "description", label: "What does this person do?", kind: "long" },
    { key: "reach", label: "Whose records", kind: "choice", options: REACH_OPTIONS },
    ...tickFields(k.ticks),
  ],
};

/** A kind as the card found it, kept so a change is carried out only on what it showed and put back by Undo. */
/** Its description may be empty as found (a kind written before descriptions were asked for); a change writes one. */
const KindBundle = z.object({ name: KindName, description: z.string().trim().max(FIELD_LIMITS.kindDescription), reach: Reach, codes: Codes });
export type KindBundle = z.infer<typeof KindBundle>;

/** Two bundles that say the same, whatever order their codes come in. */
export function sameBundle(a: KindBundle, b: KindBundle): boolean {
  return a.name === b.name && a.description === b.description && a.reach === b.reach && inOrder(a.codes).join() === inOrder(b.codes).join();
}

export const KindChange = z
  .object({
    schoolId: Id,
    kindId: Id,
    before: KindBundle,
    name: KindName,
    description: KindDescription,
    reach: Reach,
    ticks: Ticks,
    /** A kind whose people never sign in: it takes no ticks. */
    noSignIn: z.boolean(),
    holders: z.number().int().min(0),
  })
  .refine((k) => !k.noSignIn || ticked(k.ticks).length === 0, { message: "a kind with no sign-in takes no ticks" })
  .refine((k) => !sameBundle(k.before, { name: k.name, description: k.description, reach: k.reach, codes: ticked(k.ticks) }), { message: "nothing changes" });
export type KindChange = z.infer<typeof KindChange>;

/** Said when "admit children" goes from a kind: a place in the Office gives it whatever the kind says (migration 20261226120000). */
export const OFFICE_STILL_ADMITS_LINE = "Anyone on it who is in the Office still admits children and records a child leaving, as everyone in the Office does.";

/** What a kind's new codes add and take away, a line each. */
function codeLines(before: readonly string[], after: readonly string[]): string[] {
  const added = inOrder(after.filter((c) => !before.includes(c)));
  const gone = inOrder(before.filter((c) => !after.includes(c)));
  return [
    ...(added.length > 0 ? [cap(`They can now: ${canWords(added)}.`)] : []),
    ...(gone.length > 0 ? [cap(`They can no longer: ${canWords(gone)}.`)] : []),
    ...(gone.includes("pupils.admit") ? [OFFICE_STILL_ADMITS_LINE] : []),
  ];
}

export const changeKindChange: ChangeSpec<KindChange> = {
  tool: CHANGE_KIND_TOOL,
  title: "Change a kind of account",
  schema: KindChange,
  lines: (k) => [
    k.name !== k.before.name ? `${k.before.name} is renamed ${k.name}` : `${k.name} changes`,
    ...(k.description !== k.before.description ? [cap(`What they do: ${k.description}`)] : []),
    ...codeLines(k.before.codes, ticked(k.ticks)),
    ...(k.reach !== k.before.reach && !k.noSignIn ? [reachLine(k.reach, ticked(k.ticks))] : []),
    peopleLine(k.holders),
  ],
  fields: (k) => [
    { key: "name", label: "Name", kind: "text" },
    { key: "description", label: "What does this person do?", kind: "long" },
    ...(k.noSignIn ? [] : [{ key: "reach", label: "Whose records", kind: "choice" as const, options: REACH_OPTIONS }, ...tickFields(k.ticks)]),
  ],
};

export const KindReset = z.object({
  schoolId: Id,
  kindId: Id,
  name: KindName,
  /** Its ticks and reach as the card found them. */
  before: z.object({ codes: Codes, reach: Reach }),
  /** Rahat's default ticks and reach for it (DEFAULT_KINDS). */
  codes: Codes,
  reach: Reach,
  holders: z.number().int().min(0),
});
export type KindReset = z.infer<typeof KindReset>;

export const resetKindChange: ChangeSpec<KindReset> = {
  tool: RESET_KIND_TOOL,
  title: "Put a kind back to Rahat's default",
  schema: KindReset,
  lines: (k) => [
    `${k.name} goes back to Rahat's default ticks`,
    ...codeLines(k.before.codes, k.codes),
    ...(k.reach !== k.before.reach ? [reachLine(k.reach, k.codes)] : []),
    "Its name and description stay as the school wrote them.",
    peopleLine(k.holders),
  ],
  fields: [],
};

export const KindInUse = z.object({ schoolId: Id, kindId: Id, name: KindName, inUse: z.boolean(), holders: z.number().int().min(0) });
export type KindInUse = z.infer<typeof KindInUse>;

export const kindInUseChange: ChangeSpec<KindInUse> = {
  tool: KIND_IN_USE_TOOL,
  title: "Retire a kind of account, or use it again",
  schema: KindInUse,
  lines: (k) =>
    k.inUse
      ? [`${k.name} can be given again`, "Staff can be put on it again."]
      : [
          `Retire ${k.name}`,
          k.holders === 0
            ? "Nobody new can be put on it. Nobody is on it now."
            : `Nobody new can be put on it. The ${k.holders === 1 ? "one person" : `${k.holders} people`} already on it keep it until they are moved.`,
        ],
  fields: [],
};

// ── One person's abilities ─────────────────────────────────────────────────

/** Where an ability applies, in words: "across the school", "in Class I and Class II", "in 4-A". */
export function abilityWhere(a: { scope: "school" | "classes" | "section"; classNames: readonly string[]; section: string | null }): string {
  if (a.scope === "classes") return `in ${andWords(a.classNames)}`;
  if (a.scope === "section") return `in ${a.section ?? "a Section"}`;
  return "across the school";
}

/** What a place in Medical gives: seeing every child's health information and recording it (lib/school/departments.ts). */
const MEDICAL_GIVES = "health.manage";
/** Seeing children's health information, the see-only tick (lib/school/health-readers.ts). */
const SEES_HEALTH = "health.see";
/** What a place in Finance gives, looking after salaries, and See salaries (b22): each shows every employee's payslips. */
const FINANCE_GIVES = "pay.manage";
const SEES_PAY = "pay.see";

export const AbilityGive = z
  .object({
    staffId: Id,
    person: Person,
    code: z.string().refine(isAbilityCode, { message: "not an ability one person can be given" }),
    /** true: given beyond their kind. false: taken away from what their kind gives. */
    given: z.boolean(),
    scope: z.enum(["school", "classes", "section"]),
    classIds: z.array(Id).max(30),
    classNames: z.array(Name(FIELD_LIMITS.classLevelName)).max(30),
    sectionId: Id.nullable(),
    section: Label.nullable(),
    from: Day,
    /** For a take-away of what their place in Finance, Medical or Transport gives, not their kind: that department's name (#967). */
    through: Name(DEPARTMENT_NAME_MAX).optional(),
    /**
     * A take-away of what a place in Medical gives, from someone whose kind of account or an ability of their own also
     * lets them see children's health information: what else gives it, which the card names and leaves as it is. It
     * never says whose children that leaves them seeing, which the database alone works out (#1626's review).
     */
    seenAlsoBy: Name(300).optional(),
    /**
     * A take-away of seeing children's health information (health.see) from someone whom Rahat's own Medical kind or a
     * place in Medical also lets record it (health.manage), which shows it too: what gives that, which the card names and
     * leaves as it is (#1626's review).
     */
    managedAlsoBy: Name(300).optional(),
    /**
     * The same, where health.manage comes from a school's own kind or an ability of their own, which shows children's
     * health information but records none (schools_i_record_health(), 20261221200000; #1626's third review).
     */
    managedSeenBy: Name(300).optional(),
    /**
     * A take-away of looking after salaries (pay.manage) from someone whom See salaries (pay.see), from their kind or an
     * ability of their own, still lets see every employee's payslips: what gives it, which the card names and leaves as
     * it is (part 54's review of #1582).
     */
    paySeenAlsoBy: Name(300).optional(),
    /**
     * A take-away of See salaries (pay.see) from someone whom looking after salaries (pay.manage: their kind, a place in
     * Finance or an ability of their own) still lets see every employee's payslips: what gives that, named the same way.
     */
    paidAlsoBy: Name(300).optional(),
  })
  .refine((a) => (a.scope === "classes" ? a.classIds.length > 0 && a.classIds.length === a.classNames.length : a.classIds.length === 0), { message: "the Classes it applies in" })
  .refine((a) => (a.scope === "section" ? a.sectionId !== null && a.section !== null : a.sectionId === null), { message: "the Section it applies in" })
  .refine((a) => a.seenAlsoBy === undefined || (!a.given && a.through !== undefined && a.code === MEDICAL_GIVES), { message: "what else lets them see goes only with a take-away of what Medical gives" })
  .refine((a) => a.managedAlsoBy === undefined || (!a.given && a.code === SEES_HEALTH), { message: "what else lets them record goes only with a take-away of seeing health information" })
  .refine((a) => a.managedSeenBy === undefined || (!a.given && a.code === SEES_HEALTH), { message: "what else lets them see through health.manage goes only with a take-away of seeing health information" })
  .refine((a) => a.paySeenAlsoBy === undefined || (!a.given && a.code === FINANCE_GIVES), { message: "what else lets them see salaries goes only with a take-away of looking after them" })
  .refine((a) => a.paidAlsoBy === undefined || (!a.given && a.code === SEES_PAY), { message: "what else lets them look after salaries goes only with a take-away of seeing them" });
export type AbilityGive = z.infer<typeof AbilityGive>;

/**
 * What a change does, in words, for the card's first line and the line kept once it is approved: the catalogue's
 * sentence, but a take-away of what a place in Medical gives says it goes through that place, since "see children's
 * health information; records it only in Medical" read as if they would see none however else they see it (#1626's
 * review).
 */
function abilityChangeWords(a: AbilityGive): string {
  if (a.given) return `${a.person} can also ${lower(sentenceOf(a.code))} ${abilityWhere(a)}`;
  // Either salaries tick still shows every payslip once the other is taken away, so the card never says they no longer
  // see them (part 54's review of #1582).
  if (a.code === FINANCE_GIVES && a.paySeenAlsoBy !== undefined) return `${a.person} can no longer record each month's salaries ${abilityWhere(a)}`;
  if (a.code === SEES_PAY && a.paidAlsoBy !== undefined) return `${a.person} no longer has See salaries ${abilityWhere(a)}`;
  const what = a.through !== undefined && a.code === MEDICAL_GIVES ? `see or record children's health information through their place in ${a.through}` : lower(sentenceOf(a.code));
  return `${a.person} can no longer ${what} ${abilityWhere(a)}`;
}

/** Giving, taking away or ending: the ability is in force from its first day, and kept with its dates. */
export const ABILITY_STAYS_LINE = "If it was a mistake, end it on their page under Staff.";
export const ABILITY_ENDED_LINE = "If it was a mistake, give it again from a later day.";

export const giveAbilityChange: ChangeSpec<AbilityGive> = {
  tool: GIVE_ABILITY_TOOL,
  title: "Give one person an ability, or take one away",
  schema: AbilityGive,
  lines: (a) => [
    cap(`${abilityChangeWords(a)}, from ${formatDate(a.from)}`),
    a.given
      ? "This is beyond what their kind of account gives."
      : `${a.through ? `Their place in ${a.through}` : "Their kind of account"} gives it; this takes it away for them alone.`,
    ...(a.seenAlsoBy ? [`Seeing children's health information also comes from ${a.seenAlsoBy}, and this leaves that as it is.`] : []),
    ...(a.managedAlsoBy ? [`Seeing and recording children's health information also comes from ${a.managedAlsoBy}, and this leaves that as it is: take that away too to stop it.`] : []),
    ...(a.managedSeenBy ? [`Seeing children's health information also comes from ${a.managedSeenBy} (${MEDICAL_GIVES}), and this leaves that as it is.`] : []),
    ...(a.paySeenAlsoBy ? [`Seeing every employee's payslips also comes from ${a.paySeenAlsoBy} (${SEES_PAY}), and this leaves that as it is.`] : []),
    ...(a.paidAlsoBy ? [`Every employee's payslips still show through ${a.paidAlsoBy}, which lets them look after salaries (${FINANCE_GIVES}), and this leaves that as it is: take that away too to stop it.`] : []),
    ABILITY_STAYS_LINE,
  ],
  fields: [{ key: "from", label: "From", kind: "date" }],
};

export const AbilityEnd = z
  .object({ abilityId: Id, person: Person, what: Name(300), from: Day, on: Day })
  .refine((a) => a.on >= a.from, { message: "it cannot end before it started" });
export type AbilityEnd = z.infer<typeof AbilityEnd>;

export const endAbilityChange: ChangeSpec<AbilityEnd> = {
  tool: END_ABILITY_TOOL,
  title: "End one person's ability",
  schema: AbilityEnd,
  lines: (a) => [cap(`${a.person}'s ability ends: ${a.what}`), `Its last day is ${formatDate(a.on)}; it has held since ${formatDate(a.from)}.`, ABILITY_ENDED_LINE],
  fields: [{ key: "on", label: "Last day", kind: "date" }],
};

/** An ability in words, as their page lists it: "Given: see children's health information, across the school". */
export function abilityWords(a: { code: string; given: boolean; scope: "school" | "classes" | "section"; classNames: readonly string[]; section: string | null }): string {
  return `${a.given ? "Given" : "Taken away"}: ${lower(sentenceOf(a.code))}, ${abilityWhere(a)}`;
}

// ── Titles and summaries ───────────────────────────────────────────────────

export const SETUP_KIND_TITLES = {
  make: (name: string) => `Add the kind of account ${name}`,
  change: (name: string) => `Change the kind of account ${name}`,
  reset: (name: string) => `Put ${name} back to Rahat's default`,
  inUse: (name: string, inUse: boolean) => (inUse ? `Use the kind ${name} again` : `Retire the kind ${name}`),
  give: (person: string, given: boolean) => (given ? `Give ${person} an ability` : `Take an ability away from ${person}`),
  end: (person: string) => `End an ability of ${person}`,
} as const;

export const SETUP_KIND_SUMMARIES = {
  make: (k: KindMake) => cap(`Added the kind of account ${k.name}`),
  change: (k: KindChange) => cap(k.name !== k.before.name ? `Changed the kind of account ${k.before.name}, now ${k.name}` : `Changed the kind of account ${k.name}`),
  reset: (k: KindReset) => cap(`Put ${k.name} back to Rahat's default ticks`),
  inUse: (k: KindInUse) => cap(k.inUse ? `${k.name} can be given again` : `Retired the kind ${k.name}`),
  give: (a: AbilityGive) => cap(`${abilityChangeWords(a)} from ${formatDate(a.from)}`),
  end: (a: AbilityEnd) => cap(`Ended ${a.person}'s ability on ${formatDate(a.on)}: ${a.what}`),
} as const;

export const SETUP_KIND_CHANGES = [makeKindChange, changeKindChange, resetKindChange, kindInUseChange, giveAbilityChange, endAbilityChange] as const;
