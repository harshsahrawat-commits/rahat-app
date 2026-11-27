/**
 * Published results across Sections, for whoever oversees them (the
 * principal's Rahat, proposal 4, agreed by the owner on 27 November 2026:
 * "letting her query Rahat to find out things that she wants to find out").
 *
 * "Which Section of Class 9 did worst in maths?" reads Class 9's Sections side
 * by side in Mathematics; "How did 9-C do in the half-yearly?" reads 9-C's
 * half-yearly tests, subject by subject. Marks' own tools (./marks.ts) cover
 * only the groups a person keeps, so before this a principal who keeps no
 * group's marks could ask nothing about results.
 *
 * Only published tests are counted, and every number is worked out exactly as
 * a Section's "How it is doing" pages work it out (lib/marks/section-analytics.ts):
 * a mark as a share of its test's full marks, over the children in the
 * Section today, against the school's own pass mark when it has one.
 *
 * Who reads which Sections is the database's to decide, as for the person's
 * screens: the Sections are result_sections_i_see()'s (the principal and the
 * admin every Section, a vice principal or an in-charge the Classes in their
 * reach, a Class teacher her Section, a head of department the Sections their
 * subject is taught in), and each Section's results are read under the
 * person's own sign-in (readSectionResults), so a head of department's
 * answer counts only their subject's tests. A Section they may not read is
 * said to be one, never answered as having no results.
 *
 * The reads are handed in, so the tests run without a database.
 */

import { z } from "zod";
import { readSectionResults, type SectionResults } from "@/app/[school]/marks/results";
import { sectionSummary, subjectDetail, testInTerm, type AnalysisInput } from "@/lib/marks/section-analytics";
import { formatMarks } from "@/lib/marks/sheet";
import { sectionLabel } from "@/lib/school/labels";
import { readSchoolSettings } from "@/lib/settings/read";
import { readData } from "@/lib/supabase/read-guard";
import { termsFor } from "@/lib/terms";
import type { StaffToolContext } from "./context";
import type { AnyRahatTool, RahatTool } from "./shape";

/** The most Sections one read sets side by side; a bigger school names a Class or a few at a time. */
export const RESULTS_SECTIONS_MAX = 60;
/** Sections read at once, so a whole Class is quick without sending dozens of reads together. */
const AT_ONCE = 4;
/** The children named under a pass mark, per subject, before the rest are only counted. */
export const BELOW_NAMED = 30;

/** A Section of this session, with its Class. */
export type ResultsSection = {
  id: string;
  label: string;
  classId: string;
  className: string;
  classShortName: string;
  /** The Class's standard (1 for Class I, 9 for Class IX; 0 and below for the years before Class I). */
  standard: number | null;
};

export type ResultsTerm = { id: string; name: string; startsOn: string; endsOn: string };

export type ResultsReads = {
  /** The ids of the Sections whose published results the person sees (result_sections_i_see: the session that holds today). */
  seen(ctx: StaffToolContext): Promise<Set<string>>;
  /**
   * Every Section of the session that holds the seen ones, in the school's
   * order, with that session's terms. Taken from the Sections themselves, not
   * the school's current session, which the admin may already have moved on to
   * next year's while today is still in this one.
   */
  session(ctx: StaffToolContext, seen: ReadonlySet<string>): Promise<{ sections: ResultsSection[]; terms: ResultsTerm[] }>;
  /** The school's pass mark (null with none set) and its word for Class. */
  school(ctx: StaffToolContext): Promise<{ passMark: number | null; classWord: string }>;
  /** The names of the school's subjects, so a subject asked about is settled once, the same for every Section. */
  subjects(ctx: StaffToolContext): Promise<string[]>;
  /** One Section's published results, as the person may read them; null when the school has no such Section. */
  results(ctx: StaffToolContext, sectionId: string): Promise<SectionResults | null>;
};

export const REAL_RESULTS_READS: ResultsReads = {
  async seen(ctx) {
    return new Set(readData(await ctx.db.rpc("result_sections_i_see", { p_school_id: ctx.schoolId })) ?? []);
  },

  async session(ctx, seen) {
    const [first] = seen;
    if (first === undefined) return { sections: [], terms: [] };
    const sessionId = readData(await ctx.db.from("sections").select("session_id").eq("school_id", ctx.schoolId).eq("id", first).maybeSingle())?.session_id ?? null;
    if (!sessionId) return { sections: [], terms: [] };
    const [rows, terms] = await Promise.all([
      ctx.db
        .from("sections")
        .select("id, name, class_level_id, class_levels(name, short_name, sort_order, standard_level)")
        .eq("school_id", ctx.schoolId)
        .eq("session_id", sessionId),
      ctx.db.from("session_terms").select("id, name, starts_on, ends_on").eq("school_id", ctx.schoolId).eq("session_id", sessionId).order("starts_on"),
    ]);
    const sections = (readData(rows) ?? [])
      .flatMap((s) => {
        const c = s.class_levels;
        if (!c) return [];
        return [
          {
            id: s.id,
            label: sectionLabel({ name: c.name, shortName: c.short_name }, s.name),
            classId: s.class_level_id,
            className: c.name,
            classShortName: c.short_name,
            standard: c.standard_level ?? null,
            order: c.sort_order,
            name: s.name ?? "",
          },
        ];
      })
      .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, "en", { numeric: true }))
      .map((s): ResultsSection => ({ id: s.id, label: s.label, classId: s.classId, className: s.className, classShortName: s.classShortName, standard: s.standard }));
    return { sections, terms: (readData(terms) ?? []).map((t) => ({ id: t.id, name: t.name, startsOn: t.starts_on, endsOn: t.ends_on })) };
  },

  async subjects(ctx) {
    return (readData(await ctx.db.from("subjects").select("name").eq("school_id", ctx.schoolId)) ?? []).map((s) => s.name);
  },

  async school(ctx) {
    const settings = await readSchoolSettings(ctx.db, ctx.schoolId);
    return { passMark: settings.passMarkPercent, classWord: termsFor(settings).Class };
  },

  results: (ctx, sectionId) => readSectionResults({ supabase: ctx.db, schoolId: ctx.schoolId }, sectionId, { averages: false }),
};

const squash = (s: string) => s.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, "");
/** The words of a name, split wherever a letter or number stops: "UT-1" is "ut" and "1". */
const wordsOf = (s: string) =>
  s
    .normalize("NFC")
    .toLowerCase()
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter(Boolean);

/** A word that counts something: a number ("1", "UT1") or a roman numeral ("II"), which only the same word matches. */
const counting = (w: string) => /\p{N}/u.test(w) || /^[ivxl]+$/.test(w);

/**
 * Whether a subject's or a test's name fits what the person named: each word
 * they gave is in the name ("yearly" in "Half-Yearly Exam"), or begins like
 * one of its words ("maths" and "Mathematics"). A word that counts (a number,
 * "UT1", a roman numeral) must be one of the name's own words, so "Unit Test
 * 1" is not "Unit Test 10" and "Term I" is not "Term II".
 */
export function nameFits(name: string, asked: string): boolean {
  const want = wordsOf(asked);
  if (want.length === 0) return false;
  const whole = squash(name);
  const own = wordsOf(name);
  return want.every((w) => {
    if (counting(w)) return own.includes(w);
    return whole.includes(w) || own.some((o) => w.length >= 4 && o.slice(0, 4) === w.slice(0, 4));
  });
}

/**
 * The names that fit what the person named: the one called exactly that when
 * there is one, so "Science" is Science and not also Social Science;
 * otherwise every name that fits loosely ("maths" for Mathematics).
 */
export function namesFitting(names: readonly string[], asked: string): string[] {
  const exact = names.filter((n) => squash(n) === squash(asked));
  return exact.length > 0 ? exact : names.filter((n) => nameFits(n, asked));
}

const romans: Record<string, number> = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10, xi: 11, xii: 12 };

/**
 * The Sections the person meant by one name: a Section's label ("9-C"), or a
 * Class ("Class 9", "Class IX", "9", "Grade 9", "Nursery") for all its
 * Sections. Null when the school has no Section or Class called that.
 */
export function sectionsNamed(sections: readonly ResultsSection[], asked: string, classWord: string): ResultsSection[] | null {
  const key = squash(asked);
  if (key.length === 0) return null;
  const one = sections.filter((s) => squash(s.label) === key);
  if (one.length === 1) return one;
  const prefix = new RegExp(`^(?:${[classWord, "class", "grade", "standard", "std"].map(squash).join("|")})`);
  const bare = key.replace(prefix, "");
  // "Class 9-B", "Grade 9 B", "Std 9B": the Class word in front of a Section's own label.
  const byBare = bare.length > 0 && bare !== key ? sections.filter((s) => squash(s.label) === bare) : [];
  if (byBare.length === 1) return byBare;
  const standard = /^\d+$/.test(bare) ? Number(bare) : (romans[bare] ?? null);
  const classes = new Set(
    sections
      .filter(
        (s) =>
          squash(s.className) === key ||
          squash(s.classShortName) === key ||
          (bare.length > 0 && (squash(s.className).replace(prefix, "") === bare || squash(s.classShortName) === bare)) ||
          (standard !== null && standard >= 1 && s.standard === standard),
      )
      .map((s) => s.classId),
  );
  if (classes.size !== 1) return null;
  const [classId] = [...classes];
  return sections.filter((s) => s.classId === classId);
}

/**
 * The Section's results narrowed to the subjects and the test asked about:
 * what the person asked is all that is counted. The subjects are settled once
 * from the school's whole list (subjectsMeant), so every Section is counted on
 * the same subject, even one with nothing published in it yet. A test's name
 * fits loosely, so "Half-yearly" counts Maths' "Half-Yearly" and English's
 * "Half-Yearly Exam" alike.
 */
function narrowed(results: SectionResults, subjects: ReadonlySet<string> | null, test: string | null): AnalysisInput {
  const kept = results.subjects.filter((s) => subjects === null || subjects.has(s.subject));
  return {
    children: results.children,
    marks: results.marks,
    subjects: kept.map((s) => ({ subject: s.subject, tests: s.tests.filter((t) => test === null || nameFits(t.name, test)) })).filter((s) => s.tests.length > 0),
  };
}

/**
 * The Section's average over the tests counted, before it is rounded, to say
 * which Section is highest and lowest: two Sections at 45.4% and 44.6% both
 * show 45%, yet one did worse. Counted as sectionSummary counts it.
 */
function exactAverage(input: AnalysisInput, term: ResultsTerm | null): number | null {
  const shares: number[] = [];
  for (const s of input.subjects) {
    for (const t of s.tests) {
      if (t.subjectId === null || !testInTerm(t, term) || t.maxMarks <= 0) continue;
      const byChild = input.marks.get(t.id);
      for (const c of input.children) {
        const m = byChild?.get(c.studentId);
        if (m?.kind === "marks") shares.push((m.value / t.maxMarks) * 100);
      }
    }
  }
  return shares.length === 0 ? null : shares.reduce((a, b) => a + b, 0) / shares.length;
}

/** A number of marks as Marks writes it; null stays null. */
const marksOrNull = (n: number | null) => (n === null ? null : formatMarks(n));

type Ask = { sections: string[] | null; subject: string | null; test: string | null; term: string | null };

export function resultsTools(ctx: StaffToolContext, reads: ResultsReads = REAL_RESULTS_READS): AnyRahatTool[] {
  const publishedResults: RahatTool<Ask> = {
    name: "published_results",
    does: "read",
    description:
      `Published results of the Sections this person oversees, set side by side: for each Section, its average over every published test (as a percentage of each test's full marks), each subject's average, its lowest subject, and how many children are below the school's pass mark, overall and in each subject. Name Sections ("9-C"), Classes ("Class 9", for all of Class 9's Sections), or null for every Section the person sees, up to ${RESULTS_SECTIONS_MAX} at a time. Give a subject ("Maths") or a test's name ("Half-yearly", "Unit Test 1"), or both, to count only those tests: each Section then also lists those tests, one by one (when it was held, what it was out of, its average, highest and lowest marks, how many were marked, absent and below the pass mark), and names the children below the pass mark in each subject. Give a term's name to count that term only, or null for the whole session. When several Sections have an average, it says which is highest and which is lowest. Unpublished marks are never counted: they stay with the teachers until they publish.`,
    input: z.object({
      sections: z
        .array(z.string().trim().min(1).max(40))
        .min(1)
        .max(RESULTS_SECTIONS_MAX)
        .nullable()
        .describe('Sections ("9-C") or Classes ("Class 9"), or null for every Section the person sees'),
      subject: z.string().trim().min(1).max(80).nullable().describe('One subject, such as "Mathematics" or "maths"; null for every subject'),
      test: z.string().trim().min(1).max(80).nullable().describe('Words of a test\'s name, such as "Half-yearly" or "Unit Test 1"; null for every test'),
      term: z.string().trim().min(1).max(80).nullable().describe("A term's name as the school calls it; null for the whole session"),
    }),
    async run({ sections: asked, subject, test, term: termAsked }) {
      const [seen, school, subjectNames] = await Promise.all([reads.seen(ctx), reads.school(ctx), subject === null ? Promise.resolve([]) : reads.subjects(ctx)]);
      const { sections: all, terms } = await reads.session(ctx, seen);
      const visible = all.filter((s) => seen.has(s.id));
      if (visible.length === 0) return { output: { none: "This person sees no Section's published results." }, line: "No results to read" };

      let term: ResultsTerm | null = null;
      if (termAsked !== null) {
        const names = namesFitting(
          terms.map((t) => t.name),
          termAsked,
        );
        const found = terms.filter((t) => names.includes(t.name));
        if (found.length !== 1) {
          return { output: { notFound: `No one term of this session is called "${termAsked}".`, terms: terms.map((t) => t.name) }, line: "No such term" };
        }
        term = found[0]!;
      }

      let subjectsMeant: Set<string> | null = null;
      if (subject !== null) {
        subjectsMeant = new Set(namesFitting([...new Set(subjectNames)], subject));
        if (subjectsMeant.size === 0) {
          return { output: { notFound: `The school has no subject called "${subject}".`, subjects: [...new Set(subjectNames)].sort((a, b) => a.localeCompare(b, "en")) }, line: "No such subject" };
        }
      }

      let chosen: ResultsSection[] = [];
      const notTheirs: string[] = [];
      if (asked === null) chosen = visible;
      else {
        const unknown: string[] = [];
        for (const name of asked) {
          const hit = sectionsNamed(all, name, school.classWord);
          if (hit === null) {
            unknown.push(name);
            continue;
          }
          for (const s of hit) {
            if (!seen.has(s.id)) notTheirs.push(s.label);
            else if (!chosen.some((c) => c.id === s.id)) chosen.push(s);
          }
        }
        if (unknown.length > 0) {
          const classes = [...new Set(visible.map((s) => s.className))];
          return {
            output: { notFound: `No Section or ${school.classWord} called ${unknown.map((u) => `"${u}"`).join(", ")} this session.`, sectionsTheySee: visible.map((s) => s.label), classesTheySee: classes },
            line: "No such Section",
          };
        }
        if (chosen.length === 0) {
          return { output: { notAllowed: `This person does not see the published results of ${[...new Set(notTheirs)].join(", ")}.` }, line: "Not their Sections' results" };
        }
      }
      if (chosen.length > RESULTS_SECTIONS_MAX) {
        return {
          output: { notRead: `That is ${chosen.length} Sections; ask for at most ${RESULTS_SECTIONS_MAX} at a time, a ${school.classWord} or a few at a time.`, classesTheySee: [...new Set(visible.map((s) => s.className))] },
          line: "Too many Sections",
        };
      }

      const read: (SectionResults | null)[] = [];
      for (let i = 0; i < chosen.length; i += AT_ONCE) read.push(...(await Promise.all(chosen.slice(i, i + AT_ONCE).map((s) => reads.results(ctx, s.id)))));

      const pass = school.passMark;
      const narrow = subject !== null || test !== null;
      const rows = chosen.map((s, i) => {
        const results = read[i];
        if (!results) return { section: s.label, average: null as number | null, out: { section: s.label, publishedTests: 0 } };
        const input = narrowed(results, subjectsMeant, test);
        const summary = sectionSummary(input, term, pass);
        return {
          section: s.label,
          average: exactAverage(input, term),
          out: {
            section: s.label,
            children: results.children.length,
            publishedTests: summary.tests,
            averagePercent: summary.average,
            subjects: summary.subjects.map((sub) => {
              const detail = narrow ? subjectDetail(input, sub.subjectId, term, pass) : null;
              return {
                subject: sub.subject,
                tests: sub.tests,
                averagePercent: sub.average,
                ...(pass === null ? {} : { childrenBelowPassMark: sub.below }),
                ...(detail
                  ? {
                      testsOneByOne: detail.tests.map((t) => ({
                        test: t.name,
                        heldOn: t.conductedOn,
                        outOf: formatMarks(t.maxMarks),
                        averagePercent: t.average,
                        highest: marksOrNull(t.highest),
                        lowest: marksOrNull(t.lowest),
                        marked: t.marked,
                        absent: t.absent,
                        ...(pass === null ? {} : { belowPassMark: t.below }),
                      })),
                      ...(detail.below === null
                        ? {}
                        : {
                            childrenBelowPassMarkNamed: detail.below.slice(0, BELOW_NAMED).map((c) => ({ name: c.name, rollNo: c.rollNo, averagePercent: c.average === null ? null : Math.round(c.average) })),
                            ...(detail.below.length > BELOW_NAMED ? { moreBelowNotNamed: detail.below.length - BELOW_NAMED } : {}),
                          }),
                    }
                  : {}),
              };
            }),
            ...(summary.lowest ? { lowestSubject: summary.lowest.subject } : {}),
            ...(pass === null ? {} : { childrenBelowPassMarkInAnySubject: summary.below }),
          },
        };
      });

      const ranked = rows.filter((r) => r.average !== null);
      const top = ranked.length < 2 ? null : Math.max(...ranked.map((r) => r.average!));
      const bottom = ranked.length < 2 ? null : Math.min(...ranked.map((r) => r.average!));
      const counted = rows.reduce((n, r) => n + ("publishedTests" in r.out ? r.out.publishedTests : 0), 0);
      return {
        output: {
          counted: `Published tests only, ${term ? `in ${term.name}` : "over the whole session"}${subject ? `, ${subject}` : ""}${test ? `, tests named like "${test}"` : ""}. Each mark counts as a percentage of its test's full marks, for the children in the Section today; an absent child is not counted.`,
          passMark: pass === null ? "The school has set no pass mark, so nobody is counted as below it." : `${pass}%`,
          sections: rows.map((r) => r.out),
          ...(top !== null && bottom !== null && top !== bottom
            ? { highestAverage: ranked.filter((r) => r.average === top).map((r) => r.section), lowestAverage: ranked.filter((r) => r.average === bottom).map((r) => r.section) }
            : {}),
          ...(notTheirs.length > 0 ? { notTheirs: `This person does not see the published results of ${[...new Set(notTheirs)].join(", ")}, so they are left out.` } : {}),
          ...(counted === 0 ? { noneYet: "None of these Sections has a published test that fits." } : {}),
        },
        line: `${counted} published ${counted === 1 ? "test" : "tests"} in ${rows.length} ${rows.length === 1 ? "Section" : "Sections"}`,
      };
    },
  };

  return [publishedResults];
}
