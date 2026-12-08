/**
 * What the school side says about a child and an attendance rule (the
 * owner's answer 2a of 22 November 2026; docs/attendance-rules.md): the
 * lines on Your Class, the Class teacher's "Waiting for you" item for a child
 * who came close to a rule's line or fell below it, and the letter Rahat
 * drafts for the family, which the Class teacher edits and sends with one
 * press.
 *
 * Never a pronoun for the child: the child's first name, every time.
 *
 * Pure: no Supabase, no React.
 */
import { firstName } from "@/lib/notices/waiting-families";
import { dayInWords } from "@/lib/school/dates";
import type { WaitingItem } from "@/lib/waiting/items";
import { EARLY_DAYS, shownPercent, type RuleKind, type Standing } from "./count";
import type { ChildUnderRule, SectionRule } from "./section";

/** How the family was told another way fits in this many letters (record_attendance_warning()). */
export const TOLD_WORDS_MOST = 300;

/** "1 school day", "3 school days". */
const days = (n: number) => (n === 1 ? "1 school day" : `${n} school days`);
/** "1 more school day", "3 more school days". */
const more = (n: number) => (n === 1 ? "1 more school day" : `${n} more school days`);
const inWords = (iso: string) => dayInWords(iso) ?? iso;

export const STAFF_RULE_WORDS = {
  heading: "Attendance rules",
  intro: (label: string) =>
    `Each child of ${label} against the attendance rules of the Class this school year, counted from the register, every day away counted as away.`,
  kinds: { board: "The Board's rule", school: "The school's own rule" } as Record<RuleKind, string>,
  kindsInline: { board: "the Board's", school: "the school's own" } as Record<RuleKind, string>,
  rule: (kind: string, percent: number, until: string) => `${kind}: at least ${percent}%, counted up to ${until}.`,
  summary: (c: { below: number; close: number; met: number; early: number }) =>
    [
      c.below > 0 ? `${c.below} below the line` : null,
      c.close > 0 ? `${c.close} close to it` : null,
      c.met > 0 ? `${c.met} meet it` : null,
      c.early > 0 ? `${c.early} with too few days marked to say` : null,
    ]
      .filter(Boolean)
      .join(", ") + ".",
  everyoneMeets: "Every child meets it.",
  noChildren: "No child is counted under it here yet.",
  band: { below: "Below", close: "Close", met: "Meets it", early: "Too early to say" },
  /** A child's attendance figure beside their name, with its one decimal ("74.6%"); no day marked reads 0.0%. */
  figure: (percent: number | null) => shownPercent(percent ?? 0),
  /**
   * A child's line under a rule, after the name. `told` is the school days
   * still to come that a leave already told covers: what the child can still
   * miss is after them, and the days left named are the other ones.
   */
  child: (s: Standing, told = 0) => {
    const p = shownPercent(s.percent ?? 0);
    // Before the final figure: a child with no day marked stays "too early to say" after the rule's day too.
    if (s.band === "early") return s.marked === 0 ? "No days marked yet" : `${p} so far, ${s.marked} of ${EARLY_DAYS} days marked`;
    if (s.final) return s.band === "below" ? `${p}, under the line` : `${p}, met`;
    const leave = told > 0 ? `, besides ${days(told)} of leave already told` : "";
    if (s.band === "below") {
      if ((s.canMiss ?? -1) < 0) return `${p}, can no longer reach it`;
      const left = s.toCome - told;
      const named = told > 0 ? (left === 1 ? "1 other school day" : `${left} other school days`) : days(left);
      return s.canMiss === 0
        ? `${p}, can still reach it by being in school on ${left === 1 ? "the" : "all"} ${named} left${leave}`
        : `${p}, can still reach it by missing no more than ${s.canMiss} of ${named} left${leave}`;
    }
    const after = told > 0 ? `, after ${days(told)} of leave already told` : "";
    // Meeting the line today, but a leave already told takes more days than
    // the child has to spare: the line can no longer be met.
    if ((s.canMiss ?? 0) < 0) return `${p}, can no longer meet it${after}`;
    // Meeting the line with "can miss" at 0 is no school day left before the rule's day (./count.ts).
    if (s.canMiss === 0 && s.band === "met") return `${p}, meets it with no ${told > 0 ? "other " : ""}school days left${after}`;
    return s.canMiss === 0 ? `${p}, can miss no more school days${after}` : `${p}, can miss ${more(s.canMiss ?? 0)}${after}`;
  },
  warned: (band: "close" | "below", on: string) => (band === "below" ? `Family warned on ${on}, below the line` : `Family warned on ${on}, close`),
  /** A warning given before the rule last changed: it no longer counts, so the Class teacher is asked again (audit F-050). */
  warnedBefore: (on: string) => `Family warned on ${on}, before the rule changed`,
  write: "Write to the family",
  /**
   * Names the child and the rule, since a child under two rules has a letter for each and a screen reader hears only
   * this; it starts with the button's own words, so a person who clicks by voice can say what they see.
   */
  writeLabel: (name: string, kind: RuleKind) => `Write to the family of ${name} about ${STAFF_RULE_WORDS.kindsInline[kind]} rule`,
  item: {
    close: (name: string, kind: string, percent: number) => `${name} is close to ${kind} ${percent}%`,
    below: (name: string, kind: string, percent: number) => `${name} is under ${kind} ${percent}%`,
    /** Meeting it today, but a leave already told puts it out of reach. */
    cannot: (name: string, kind: string, percent: number) => `${name} can no longer meet ${kind} ${percent}%`,
    /** `told` is what the family heard before, from `toldBefore` below; with nothing told, it says so. */
    detail: (label: string, s: Standing, told: number, until: string, toldBefore: string | null = null) =>
      `${label}: ${STAFF_RULE_WORDS.child(s, told)}, up to ${until}. ${toldBefore ?? "The family has not been warned yet."}`,
    /**
     * A family warned that the child was close is asked again once the child is below, so the item says what they
     * were told rather than that they were never warned.
     */
    warned: (band: "close" | "below", on: string) =>
      `The family was warned on ${on} that the child was ${band === "below" ? "below the line" : "close to the line"}.`,
    /** A warning given before the rule last changed no longer counts (audit F-050). */
    warnedBefore: (on: string) => `The family was warned on ${on}, before the rule changed.`,
    action: "Write to the family",
  },
};

const W = STAFF_RULE_WORDS;

/**
 * What the child's family was told under the rule, as the line under the child's figure, or null when nothing yet.
 * A warning given before the rule last changed is said as such, so the Class teacher who is asked again sees why
 * (audit F-050).
 */
export function familyWarnedLine(child: Pick<ChildUnderRule, "warned" | "warnedBeforeChange">): string | null {
  if (child.warned) return W.warned(child.warned.band, inWords(child.warned.on));
  if (child.warnedBeforeChange) return W.warnedBefore(inWords(child.warnedBeforeChange.on));
  return null;
}

/**
 * The Class teacher's items: one for each child of their Section who is
 * close to a rule's line or below it with no warning yet at that band. It
 * goes once the family is warned, or once the child is no longer close.
 */
export function attendanceRuleItems(slug: string, sectionLabel: string, rules: readonly SectionRule[], today: string): WaitingItem[] {
  const items: WaitingItem[] = [];
  for (const rule of rules) {
    for (const child of rule.children) {
      if (!child.needsWarning) continue;
      const band = child.standing.band === "below" ? "below" : "close";
      items.push({
        key: `attendance-rule:${rule.id}:${child.studentId}:${band}`,
        what: (band === "close" && (child.standing.canMiss ?? 0) < 0 ? W.item.cannot : W.item[band])(child.name, W.kindsInline[rule.setBy], rule.minPercent),
        detail: W.item.detail(
          sectionLabel,
          child.standing,
          child.toldAhead,
          inWords(rule.countedUntil),
          child.warned
            ? W.item.warned(child.warned.band, inWords(child.warned.on))
            : child.warnedBeforeChange
              ? W.item.warnedBefore(inWords(child.warnedBeforeChange.on))
              : null,
        ),
        dueOn: null,
        arrivedOn: today,
        arrived: null,
        urgent: false,
        href: letterHref(slug, child.studentId, rule.id),
        action: W.item.action,
      });
    }
  }
  return items;
}

/** Where the letter about a child and a rule is written. */
export function letterHref(slug: string, studentId: string, ruleId: string): string {
  return `/${slug}/students/${studentId}/attendance-letter?rule=${ruleId}`;
}

export const LETTER_WORDS = {
  title: (first: string) => `${first}'s attendance`,
  greeting: "Dear parent,",
  figure: (first: string, percent: number, present: number, marked: number, upTo: string) =>
    `${first}'s attendance this school year is ${shownPercent(percent)}: in school on ${present} of the ${marked} days the register was taken, up to ${upTo}.`,
  rule: (kind: string, className: string, percent: number, until: string) =>
    `${kind} for ${className} asks for at least ${percent}% attendance, counted up to ${until}.`,
  boardExam: "A child under it may not be allowed to sit the Board exams.",
  close: (first: string, canMiss: number) =>
    canMiss === 0
      ? `${first} can miss no more school days up to then and still meet it.`
      : `${first} can miss only ${more(canMiss)} up to then and still meet it.`,
  /** `left` is the school days still to come that no leave already told covers ("other" when one does). */
  belowCanReach: (first: string, canMiss: number, left: number, other: boolean) => {
    const kind = other ? "other school" : "school";
    return canMiss === 0
      ? `${first} is under it now. Being in school on ${left === 1 ? `the 1 ${kind} day` : `every one of the ${left} ${kind} days`} left up to then brings ${first} back to it.`
      : `${first} is under it now. Being in school on all but ${canMiss} of the ${left} ${kind} days left up to then brings ${first} back to it.`;
  },
  belowCannot: (first: string, until: string) => `${first} is under it now and can no longer reach it by ${until}. Please speak to me about it.`,
  /** The rule's day has passed: the figure is the one on that day, so nothing is said of days to come. */
  belowFinal: (first: string, until: string) => `${first} was under it on ${until}, the day it is counted up to. Please speak to me about it.`,
  /** Meeting it today, but a leave already told takes more school days than the child has to spare. */
  toldCannot: (first: string, until: string) =>
    `${first} meets it today, but can no longer meet it by ${until}, even in school on every other day left. Please speak to me about it.`,
  told: (n: number) => `This counts the ${days(n)} of leave already told.`,
  medical: (n: number) => (n === 1 ? "Of the days away, 1 was medical leave." : `Of the days away, ${n} were medical leave.`),
  ask: (first: string) => `Please make sure ${first} comes to school on every school day, and tell us through Rahat if ${first} has to be away.`,
};

/**
 * The letter Rahat drafts to the family about a child and a rule: the
 * child's figure, the rule, what the child can still miss, and the ask. The
 * Class teacher edits it before it goes; the sign-off is the sender's.
 */
export function draftLetter(input: {
  child: ChildUnderRule;
  rule: Pick<SectionRule, "setBy" | "minPercent" | "countedUntil" | "className">;
  /** Whether the rule is the Board's line for a Class that sits the Board exams. */
  boardExam: boolean;
  today: string;
  signOff: readonly string[];
}): { title: string; body: string } {
  const { child, rule, today } = input;
  const s = child.standing;
  const first = firstName(child.name);
  const until = inWords(rule.countedUntil);
  const upTo = inWords(today < rule.countedUntil ? today : rule.countedUntil);
  const L = LETTER_WORDS;
  const ruleLine = [L.rule(W.kinds[rule.setBy], rule.className, rule.minPercent, until), input.boardExam ? L.boardExam : null].filter(Boolean).join(" ");
  const where =
    s.band === "below"
      ? s.final
        ? L.belowFinal(first, until)
        : (s.canMiss ?? -1) >= 0
          ? L.belowCanReach(first, s.canMiss ?? 0, s.toCome - child.toldAhead, child.toldAhead > 0)
          : L.belowCannot(first, until)
      : (s.canMiss ?? 0) < 0
        ? L.toldCannot(first, until)
        : L.close(first, s.canMiss ?? 0);
  const whereLine = [where, child.toldAhead > 0 ? L.told(child.toldAhead) : null, s.medicalLeave > 0 ? L.medical(s.medicalLeave) : null]
    .filter(Boolean)
    .join(" ");
  const body = [L.greeting, L.figure(first, s.percent ?? 0, s.present, s.marked, upTo), ruleLine, whereLine, L.ask(first), input.signOff.join("\n")]
    .filter((p) => p.length > 0)
    .join("\n\n");
  return { title: L.title(first), body };
}
