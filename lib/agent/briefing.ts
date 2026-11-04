/**
 * What Rahat is told at the start of every question (the agent plan,
 * "This school"): Rahat's own rules, a short briefing on the school, and one
 * line about the person asking.
 *
 * The order is the prompt cache's (the models recommendation, section 4):
 * the rules and the school's briefing are the same for every member of
 * staff at that school on that day, so they come first, with the cache mark
 * after them, and the person's line follows. A model re-reads a cached
 * opening at a twentieth of its input price.
 *
 * Everything is read through the person's own sign-in, so row-level
 * security decides what Rahat is told exactly as it decides what a screen
 * shows. A failed read throws (readData), and the question ends with "Rahat
 * can't answer right now" rather than a briefing with a hole in it.
 *
 * The staff side only, for now: the parent side's line (their children and
 * their Sections) comes with the parent side of the box, pull request 5.
 */

import { readMyClasses } from "@/lib/school/new-in-my-classes";
import { dayWithWeekday } from "@/lib/school/dates";
import { sectionLabel } from "@/lib/school/labels";
import { settingsFromRows, type SchoolSettings } from "@/lib/settings/registry";
import { readData } from "@/lib/supabase/read-guard";
import { termsFor } from "@/lib/terms";
import type { createClient } from "@/lib/supabase/server";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

/**
 * Rahat's own rules, the same for every school. Rahat speaks to staff and
 * parents in its own name: never as an AI, an assistant, an agent or a bot
 * (the product rule for every screen). English only, until the race shows
 * Hindi and Hinglish answers are as good (the owner's answer 6).
 */
export const RAHAT_RULES = [
  "You are Rahat, the school's own app, answering a member of the school in Rahat's panel.",
  "Call yourself Rahat. Never call yourself an AI, an assistant, an agent, a bot or a model, and never name the company that made the model.",
  "Answer from the school's records only. Use the tools to read them; never guess a name, a number, a mark or a date. If no tool can tell you, say plainly what you cannot see.",
  "Use the school's own words for its Classes and Sections, and Indian school terms. Write dates day first, in words: 4 November 2026.",
  "Be brief: a short answer first, then the detail the person needs. Plain sentences, no headings unless a list helps.",
  "Write in English.",
].join("\n");

/** What the briefing says about the school. */
export type SchoolFacts = {
  name: string;
  board: string | null;
  /** Today in India, YYYY-MM-DD. */
  today: string;
  session: string | null;
  term: string | null;
  settings: SchoolSettings;
  /** The Classes in the school's order, each with this session's Sections. */
  classes: { name: string; sections: string[] }[];
};

/** What the person's line says about a member of staff. */
export type StaffFacts = {
  name: string | null;
  kind: string | null;
  post: string | null;
  classTeacherOf: string[];
  teaches: { subject: string; sections: string[] }[];
};

/** "21:00" as "9 pm", "06:30" as "6:30 am". */
export function clockInWords(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`;
}

/** The school's briefing: the same text for every member of its staff today. */
export function schoolBriefing(f: SchoolFacts): string {
  const { passMarkPercent, quietHours } = f.settings;
  const t = termsFor(f.settings);
  const lines = [
    `School: ${f.name}${f.board ? ` (${f.board})` : ""}.`,
    `Today is ${dayWithWeekday(f.today) ?? f.today}, in India.`,
    f.session ? `Session ${f.session}${f.term ? `, ${f.term}` : ""}.` : "No session is set up yet.",
    `This school says "${t.Class}" and "${t.Section}".${passMarkPercent === null ? "" : ` The pass mark is ${passMarkPercent}%.`}`,
    `Quiet hours, when Rahat sends nothing: ${clockInWords(quietHours.from)} to ${clockInWords(quietHours.to)}.`,
  ];
  if (f.classes.length > 0) {
    lines.push(`${t.Classes} and their ${t.Sections} this session:`);
    for (const c of f.classes) lines.push(`- ${c.name}: ${c.sections.length > 0 ? c.sections.join(", ") : `no ${t.Sections}`}`);
  }
  return lines.join("\n");
}

/** The one line about the member of staff asking. */
export function staffLine(f: StaffFacts, settings: Pick<SchoolSettings, "termForClass">): string {
  const who = [f.kind, f.post].filter((x): x is string => !!x && x.trim().length > 0);
  const parts = [`You are answering ${f.name?.trim() || "a member of staff"}${who.length > 0 ? `, ${who.join(", ")}` : ""}.`];
  if (f.classTeacherOf.length > 0) parts.push(`${settings.termForClass} teacher of ${f.classTeacherOf.join(", ")}.`);
  if (f.teaches.length > 0) {
    parts.push(`Teaches ${f.teaches.map((t) => (t.sections.length > 0 ? `${t.subject} in ${t.sections.join(", ")}` : t.subject)).join("; ")}.`);
  }
  return parts.join(" ");
}

const byOrder = (a: { sort_order: number; name: string }, b: { sort_order: number; name: string }) =>
  a.sort_order - b.sort_order || a.name.localeCompare(b.name, "en-IN", { numeric: true });

/** The school's facts for its briefing, with every Section's label for the person's line. */
export async function readSchoolFacts(
  db: ServerSupabase,
  schoolId: string,
  today: string,
): Promise<{ facts: SchoolFacts; sectionLabels: Map<string, string> }> {
  const school = readData(
    await db.from("schools").select("name, board, current_session_id").eq("id", schoolId).maybeSingle(),
  );
  if (!school) throw new Error("school not readable");
  const sessionId = school.current_session_id;
  const [settingsRead, sessionRead, termsRead, levelsRead, sectionsRead] = await Promise.all([
    db.from("school_settings").select("key, value").eq("school_id", schoolId),
    sessionId ? db.from("academic_sessions").select("name").eq("id", sessionId).maybeSingle() : null,
    sessionId
      ? db.from("session_terms").select("name").eq("session_id", sessionId).lte("starts_on", today).gte("ends_on", today)
      : null,
    db.from("class_levels").select("id, name, short_name, sort_order").eq("school_id", schoolId),
    sessionId ? db.from("sections").select("id, name, class_level_id").eq("school_id", schoolId).eq("session_id", sessionId) : null,
  ]);
  const settings = settingsFromRows(readData(settingsRead) ?? []);
  const session = sessionRead ? readData(sessionRead) : null;
  const terms = termsRead ? (readData(termsRead) ?? []) : [];
  const levels = (readData(levelsRead) ?? []).sort(byOrder);
  const sections = sectionsRead ? (readData(sectionsRead) ?? []) : [];

  const sectionLabels = new Map<string, string>();
  const classes = levels.map((level) => {
    const labels = sections
      .filter((s) => s.class_level_id === level.id)
      .map((s) => {
        const label = sectionLabel({ name: level.name, shortName: level.short_name }, s.name);
        sectionLabels.set(s.id, label);
        return label;
      })
      .sort((a, b) => a.localeCompare(b, "en-IN", { numeric: true }));
    return { name: level.name, sections: labels };
  });

  return {
    facts: {
      name: school.name,
      board: school.board,
      today,
      session: session?.name ?? null,
      term: terms.length === 1 ? terms[0].name : null,
      settings,
      classes,
    },
    sectionLabels,
  };
}

/** The facts for a member of staff's line: their kind, post, Class teacher's Sections and teaching today. */
export async function readStaffFacts(
  db: ServerSupabase,
  { schoolId, staffId, today, sectionLabels }: { schoolId: string; staffId: string; today: string; sectionLabels: Map<string, string> },
): Promise<StaffFacts> {
  const me = readData(await db.from("staff").select("full_name, kind_id, designation_id").eq("id", staffId).maybeSingle());
  if (!me) throw new Error("staff row not readable");
  const [kindRead, postRead, mine] = await Promise.all([
    me.kind_id ? db.from("staff_kinds").select("name").eq("id", me.kind_id).maybeSingle() : null,
    me.designation_id ? db.from("staff_designations").select("name").eq("id", me.designation_id).maybeSingle() : null,
    readMyClasses(db, { schoolId, staffId, today }),
  ]);

  const teaches: StaffFacts["teaches"] = [];
  if (mine.groups.length > 0) {
    const [groupsRead, groupSectionsRead] = await Promise.all([
      db.from("teaching_groups").select("id, subject_id").in("id", mine.groups),
      db.from("teaching_group_sections").select("teaching_group_id, section_id").in("teaching_group_id", mine.groups),
    ]);
    const groups = readData(groupsRead) ?? [];
    const groupSections = readData(groupSectionsRead) ?? [];
    const subjectIds = [...new Set(groups.map((g) => g.subject_id))];
    const subjects = subjectIds.length > 0 ? (readData(await db.from("subjects").select("id, name").in("id", subjectIds)) ?? []) : [];
    const subjectName = new Map(subjects.map((s) => [s.id, s.name] as const));
    // One entry a subject, with every Section the person teaches it in.
    const bySubject = new Map<string, Set<string>>();
    for (const g of groups) {
      const name = subjectName.get(g.subject_id);
      if (!name) continue;
      const set = bySubject.get(name) ?? new Set<string>();
      for (const gs of groupSections) {
        const label = gs.teaching_group_id === g.id ? sectionLabels.get(gs.section_id) : undefined;
        if (label) set.add(label);
      }
      bySubject.set(name, set);
    }
    const sorted = (s: Iterable<string>) => [...s].sort((a, b) => a.localeCompare(b, "en-IN", { numeric: true }));
    for (const subject of sorted(bySubject.keys())) teaches.push({ subject, sections: sorted(bySubject.get(subject)!) });
  }

  return {
    name: me.full_name,
    kind: kindRead ? (readData(kindRead)?.name ?? null) : null,
    post: postRead ? (readData(postRead)?.name ?? null) : null,
    classTeacherOf: [...mine.classSections]
      .map((id) => sectionLabels.get(id))
      .filter((x): x is string => !!x)
      .sort((a, b) => a.localeCompare(b, "en-IN", { numeric: true })),
    teaches,
  };
}

/** What a staff question opens with: the cached part, then the person's line. */
export type Briefing = { cached: string; person: string };

export async function staffBriefing(
  db: ServerSupabase,
  who: { schoolId: string; staffId: string; today: string },
): Promise<Briefing> {
  const { facts, sectionLabels } = await readSchoolFacts(db, who.schoolId, who.today);
  const staff = await readStaffFacts(db, { ...who, sectionLabels });
  return { cached: `${RAHAT_RULES}\n\n${schoolBriefing(facts)}`, person: staffLine(staff, facts.settings) };
}
