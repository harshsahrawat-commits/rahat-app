/**
 * The page that asks a parent whether the school may keep their child's record
 * in Rahat (the owner, 22 December 2026, option A; docs/parents-consent.md):
 * the contract of GET and POST /api/parent/consent, and every decision the
 * page makes, as plain functions.
 *
 * THE PAGE'S WORDS ARE NOT IN THIS CODE. They come from the database
 * (consent_words(), 20261225030000), a row for each version, language and
 * revision, so an answer proves what was read. This file says which parts a
 * row must have (`isConsentWords`) and fills in the names. Everything a
 * parent reads on the page and in the emailed copy, its buttons included, is
 * in the row, so a new language is one more row and no code.
 *
 * The database decides who is asked, for whom, and whether an answer counts
 * (parent_consents(), answer_consent()).
 */

import { firstNameOf } from "@/lib/requests/absence";
import { dayInWords } from "@/lib/school/dates";
import { todayInIndia } from "@/lib/attendance/register";
import type { Database } from "@/lib/supabase/database.types";

type Fns = Database["public"]["Functions"];
type ConsentRow = Fns["parent_consents"]["Returns"][number];
type WordsRow = Fns["consent_words"]["Returns"][number];

// ── The words ────────────────────────────────────────────────────────────────

/** What a sentence for each relation may be recorded as; any other relation, or none, uses `other`. */
const RELATIONS = ["mother", "father", "guardian"] as const;
type Relation = (typeof RELATIONS)[number] | "other";

/** One part under the table: a heading and its paragraphs, and what opens when the parent asks for more. */
export type ConsentPart = { heading: string; lines: string[]; more?: { label: string; lines: string[] } };

/**
 * One language of one version of the page. A line may hold {school}, {name} (a
 * child's full name, for the question and the line the parent ticks), {child}
 * (the first name), {parent} and {contact}, **bold** words and [a link](https://…). A word that
 * changes with the number of children asked about holds both forms, one child
 * first: "{child} {stays|stay} in the same Class."
 */
export type ConsentWords = {
  /** The language in its own name, on the language switch. */
  name: string;
  title: string;
  intro: string;
  columns: { what: string; why: string; who: string };
  /** One kind of data each: its name, what it holds, why it is kept and who can see it. */
  rows: Array<{ title: string; what: string; why: string; who: string }>;
  parts: ConsentPart[];
  answer: {
    /** Asked when one sign-in speaks for more than one parent. */
    which: string;
    /** The line the parent ticks, for the relation the school recorded: "I am {name}'s mother and I am 18 or older." */
    adult: Record<Relation, string>;
    agree: string;
    refuse: string;
    saving: string;
    /** Under the buttons: what is saved, and where the copy goes. */
    note: string;
  };
  /** The answer that stands, above the page once there is one: "{parent} agreed on {day}." */
  answered: { yes: string; no: string };
  /** After "Don't agree", where it closed the child's family pages: what is closed, and the way back. */
  refused: { title: string; lines: string[]; change: string };
  errors: { who: string; adult: string; changed: string; failed: string };
  /** The copy emailed to the parent. {answer} is the button pressed, {day} the day. */
  copy: { subject: string; opening: string; closing: string };
};

/** One language offered, with what an answer must name. */
export type ConsentLanguage = { version: number; language: string; revision: number; words: ConsentWords };

const text = (v: unknown): v is string => typeof v === "string" && v.trim() !== "";
const texts = (v: unknown): v is string[] => Array.isArray(v) && v.length > 0 && v.every(text);
const record = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const all = (v: unknown, keys: readonly string[]): boolean => record(v) && keys.every((k) => text(v[k]));

/** Whether a row of words has every part the page and the emailed copy show. A row that has not is never shown half-empty. */
export function isConsentWords(v: unknown): v is ConsentWords {
  if (!all(v, ["name", "title", "intro"]) || !record(v)) return false;
  if (!all(v.columns, ["what", "why", "who"])) return false;
  if (!Array.isArray(v.rows) || v.rows.length === 0 || !v.rows.every((r) => all(r, ["title", "what", "why", "who"]))) return false;
  if (!Array.isArray(v.parts) || v.parts.length === 0) return false;
  if (!v.parts.every((p) => record(p) && text(p.heading) && texts(p.lines) && (p.more === undefined || (record(p.more) && text(p.more.label) && texts(p.more.lines))))) return false;
  if (!all(v.answer, ["which", "agree", "refuse", "saving", "note"]) || !record(v.answer) || !all(v.answer.adult, [...RELATIONS, "other"])) return false;
  if (!all(v.answered, ["yes", "no"])) return false;
  if (!record(v.refused) || !all(v.refused, ["title", "change"]) || !texts(v.refused.lines)) return false;
  return all(v.errors, ["who", "adult", "changed", "failed"]) && all(v.copy, ["subject", "opening", "closing"]);
}

/** English first, then the others as the database lists them. */
export function toLanguages(rows: readonly WordsRow[]): ConsentLanguage[] {
  const good = rows.flatMap((r) => (isConsentWords(r.words) ? [{ version: r.version, language: r.language, revision: r.revision, words: r.words }] : []));
  return [...good.filter((l) => l.language === "en"), ...good.filter((l) => l.language !== "en")];
}

// ── Whom the page is about ───────────────────────────────────────────────────

/** A parent this sign-in may answer as. */
export type ConsentPerson = { id: string; name: string; relation: string | null };
/** Whom the school's families ask about their data. */
export type ConsentContact = { name: string; phone: string | null; email: string | null };

export type ConsentChild = {
  studentId: string;
  studentName: string;
  schoolId: string;
  schoolName: string;
  people: ConsentPerson[];
  contact: ConsentContact | null;
  /** Not answered the version in force yet. */
  needsAnswer: boolean;
  /** The answer that stands from this sign-in, to whichever version; null when there is none. */
  answer: { agreed: boolean; at: string; byName: string; byRelation: string | null } | null;
};

/** What GET /api/parent/consent answers, beside `ok`. */
export type Consent = { languages: ConsentLanguage[]; children: ConsentChild[] };

const orNull = (v: unknown): string | null => (text(v) ? v : null);

/** Built field by field, so a function that grows a column never widens what a family is sent. */
export function toConsentChildren(rows: readonly ConsentRow[]): ConsentChild[] {
  return rows.map((r) => ({
    studentId: r.student_id,
    studentName: r.student_name,
    schoolId: r.school_id,
    schoolName: r.school_name,
    people: (Array.isArray(r.people) ? r.people : []).flatMap((p) =>
      record(p) && text(p.id) && text(p.name) ? [{ id: p.id, name: p.name, relation: typeof p.relation === "string" ? p.relation : null }] : [],
    ),
    contact: record(r.contact) && text(r.contact.name) ? { name: r.contact.name, phone: orNull(r.contact.phone), email: orNull(r.contact.email) } : null,
    needsAnswer: r.needs_answer,
    answer:
      r.agreed === null || r.answered_at === null
        ? null
        : { agreed: r.agreed, at: r.answered_at, byName: r.answered_by_name ?? "", byRelation: r.answered_by_relation },
  }));
}

/** The children one press answers for: of one school, with the same parents to answer. */
export type ConsentGroup = {
  key: string;
  schoolId: string;
  schoolName: string;
  contact: ConsentContact | null;
  people: ConsentPerson[];
  children: ConsentChild[];
};

/**
 * Brothers and sisters at one school are one page and one press. A child whose
 * parents on record differ gets a page of their own, since "I am the mother"
 * would not be true of both.
 */
export function consentGroups(children: readonly ConsentChild[]): ConsentGroup[] {
  const groups = new Map<string, ConsentGroup>();
  for (const c of children) {
    const who = c.people.map((p) => `${p.id}:${relationOf(p)}`).sort();
    const key = [c.schoolId, ...who].join("|");
    const group = groups.get(key) ?? { key, schoolId: c.schoolId, schoolName: c.schoolName, contact: c.contact, people: c.people, children: [] };
    group.children.push(c);
    groups.set(key, group);
  }
  return [...groups.values()];
}

/** The page to ask now: the first with a child nobody has answered for. None when there are no words to show. */
export function consentToAsk(consent: Consent): ConsentGroup | null {
  if (consent.languages.length === 0) return null;
  return consentGroups(consent.children.filter((c) => c.needsAnswer))[0] ?? null;
}

/** One child's own page, to change the answer: from their page or from the card of a child whose pages are closed. */
export function consentToChange(consent: Consent, studentId: string | null): ConsentGroup | null {
  if (consent.languages.length === 0) return null;
  const child = consent.children.find((c) => c.studentId === studentId);
  return child ? (consentGroups([child])[0] ?? null) : null;
}

/** The language the page opens in: the first the browser asks for that the page is in, else the first it is in (English). */
export function startLanguage(languages: readonly Pick<ConsentLanguage, "language">[], wanted: readonly string[]): string | null {
  const offered = languages.map((l) => l.language);
  return wanted.map((w) => w.split("-")[0]!.toLowerCase()).find((w) => offered.includes(w)) ?? offered[0] ?? null;
}

/** The children whose family pages a "Don't agree" closed: a no that stands, and the family's own list no longer has them. */
export function closedByRefusal(consent: Consent, readable: readonly string[]): ConsentChild[] {
  if (consent.languages.length === 0) return [];
  return consent.children.filter((c) => c.answer?.agreed === false && !readable.includes(c.studentId));
}

function relationOf(person: Pick<ConsentPerson, "relation">): Relation {
  const said = person.relation?.trim().toLowerCase();
  return RELATIONS.find((r) => r === said) ?? "other";
}

// ── The page, filled in ──────────────────────────────────────────────────────

export type ConsentFill = { school: string; name: string; child: string; parent: string; contact: string; /** More than one child: {one|many} takes its second form. */ many: boolean };

/** "Mr Verma: 98100 00000, office@sunrise.example", the name alone, or the school when it has neither. */
export function contactLine(contact: ConsentContact | null, school: string): string {
  if (!contact) return school;
  const reach = [contact.phone, contact.email].filter((v): v is string => v !== null).join(", ");
  return reach ? `${contact.name}: ${reach}` : contact.name;
}

/** The names a page shows, joined as its own language joins them: "Kabir and Riya". */
export function consentFill(group: Pick<ConsentGroup, "schoolName" | "contact" | "people" | "children">, language: string, who: string | null): ConsentFill {
  const list = new Intl.ListFormat([language, "en"], { style: "long", type: "conjunction" });
  const parents = group.people.filter((p) => who === null || p.id === who);
  const full = group.children.map((c) => c.studentName);
  const first = full.map(firstNameOf);
  return {
    school: group.schoolName,
    name: list.format(full),
    child: list.format(new Set(first).size === first.length ? first : full),
    parent: list.format(parents.map((p) => p.name)),
    contact: contactLine(group.contact, group.schoolName),
    many: group.children.length > 1,
  };
}

/** The names put into a line, and each {one|many} as the number of children asks. In one pass, so a name that itself holds "{school}" stays as it is. */
export function fill(line: string, names: Readonly<Record<string, string | boolean>>): string {
  return line.replace(/\{([a-z]+)\}|\{([^{}|]+)\|([^{}|]+)\}/g, (whole, key?: string, one?: string, many?: string) => {
    if (key === undefined) return names.many === true ? many! : one!;
    const name = Object.hasOwn(names, key) ? names[key] : null;
    return typeof name === "string" ? name : whole;
  });
}

/** The line the parent ticks, for the parent answering; none until one is picked. */
export function adultLine(words: ConsentWords, person: ConsentPerson | null, names: ConsentFill): string | null {
  return person ? fill(words.answer.adult[relationOf(person)], names) : null;
}

export type Piece = { kind: "text" | "bold"; text: string } | { kind: "link"; text: string; href: string };

/** A line of the page as its pieces: plain words, **bold** ones and [links](https://…). Only https links; anything else stays as written. */
export function pieces(line: string, names: ConsentFill): Piece[] {
  // Split before the names go in, so a name can never become a link or bold words.
  const out: Piece[] = [];
  let from = 0;
  for (const m of line.matchAll(/\*\*([^*]+)\*\*|\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g)) {
    if (m.index > from) out.push({ kind: "text", text: fill(line.slice(from, m.index), names) });
    if (m[1] !== undefined) out.push({ kind: "bold", text: fill(m[1], names) });
    else out.push({ kind: "link", text: fill(m[2]!, names), href: m[3]! });
    from = m.index + m[0].length;
  }
  if (from < line.length) out.push({ kind: "text", text: fill(line.slice(from), names) });
  return out;
}

/** The same line for an email: a link's address in brackets after its words. */
export function plainLine(line: string, names: ConsentFill): string {
  return pieces(line, names)
    .map((p) => (p.kind === "link" ? `${p.text} (${p.href})` : p.text))
    .join("");
}

/** Every word the parent read, as plain text, for the emailed copy. */
export function consentAsText(words: ConsentWords, names: ConsentFill): string {
  const line = (l: string) => plainLine(l, names);
  return [
    line(words.title),
    line(words.intro),
    words.rows.map((r) => `${line(r.title)}: ${line(r.what)}\n  ${words.columns.why}: ${line(r.why)}\n  ${words.columns.who}: ${line(r.who)}`).join("\n\n"),
    ...words.parts.map((p) => [line(p.heading), ...p.lines.map(line), ...(p.more ? [`${line(p.more.label)}:`, ...p.more.lines.map((l) => `- ${line(l)}`)] : [])].join("\n")),
  ].join("\n\n");
}

// ── An answer ────────────────────────────────────────────────────────────────

/** The names one child's page was filled in with. */
export type ConsentShown = { school: string; child: string; contact: ConsentContact | null; parent: string; relation: string | null };

/**
 * The names a press sends back, by child, each exactly as parent_consents()
 * gave it. The database keeps them with the answer and refuses the press when
 * one of them has changed since, so the record never names someone the parent
 * did not read.
 */
export function consentShown(group: Pick<ConsentGroup, "children">, who: string): Record<string, ConsentShown> {
  return Object.fromEntries(
    group.children.flatMap((c) => {
      const person = c.people.find((p) => p.id === who);
      return person ? [[c.studentId, { school: c.schoolName, child: c.studentName, contact: c.contact, parent: person.name, relation: person.relation }]] : [];
    }),
  );
}

/** The body of POST /api/parent/consent. */
export type ConsentAsked = {
  children: string[];
  who: string;
  agree: boolean;
  adult: boolean;
  version: number;
  language: string;
  revision: number;
  shown: Record<string, ConsentShown>;
};

/** What the endpoint answers a refusal with: its words, and which of the page's own error lines says it in the parent's language. */
export type ConsentRefusal = keyof ConsentWords["errors"];

/**
 * The database's refusals (answer_consent()'s hints), as the page tells them.
 * Where the page itself is out of date, trying again would be refused again,
 * so it is `changed` and the page is read again: the words, a name, a child
 * taken off the family's list, or a parent who may no longer answer on this
 * sign-in.
 */
export const CONSENT_REFUSALS: Record<string, { error: string; field: ConsentRefusal; status: 400 | 404 | 409 }> = {
  not_yours: { error: "That child isn't on your list.", field: "changed", status: 404 },
  school: { error: "Answer for one school at a time.", field: "failed", status: 400 },
  answer: { error: "Choose Agree or Don't agree.", field: "failed", status: 400 },
  words: { error: "This page has changed. Read it again, then answer.", field: "changed", status: 409 },
  words_changed: { error: "This page has changed. Read it again, then answer.", field: "changed", status: 409 },
  who: { error: "This page has changed. Read it again, then answer.", field: "changed", status: 409 },
  adult: { error: "Tick that you are 18 or older to agree.", field: "adult", status: 400 },
};

/** A day of the page and of the emailed copy, in India and in the page's own language: "14 May 2027". */
export function consentDay(at: string, language: string): string {
  return new Intl.DateTimeFormat([language === "en" ? "en-IN" : `${language}-IN`, "en-IN"], { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata", numberingSystem: "latn" }).format(new Date(at));
}

/** The answer that stands, in the page's own words. */
export function answeredLine(words: ConsentWords, answer: NonNullable<ConsentChild["answer"]>, language: string): string {
  return fill(answer.agreed ? words.answered.yes : words.answered.no, { parent: answer.byName, day: consentDay(answer.at, language) });
}

/** What stops the page before it asks: nobody chosen, or a yes without the tick. A no needs no tick. */
export function answerStops(input: { who: string | null; agree: boolean; adult: boolean }): "who" | "adult" | null {
  if (!input.who) return "who";
  return input.agree && !input.adult ? "adult" : null;
}

/** "Agreed by Sunita Mehta (mother), 14 May 2027", as the child's record and the family's page say it. */
export function answerLine(answer: { agreed: boolean; at: string; byName: string; byRelation: string | null }): string {
  const who = answer.byRelation?.trim() ? `${answer.byName} (${answer.byRelation.trim()})` : answer.byName;
  return `${answer.agreed ? "Agreed" : "Not agreed"} by ${who}, ${dayInWords(todayInIndia(new Date(answer.at))) ?? ""}`;
}
