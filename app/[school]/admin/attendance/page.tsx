import type { Metadata } from "next";
import Link from "next/link";
import { boardGap, carriedProposal, cbseProposal, type RuleDraft } from "@/lib/attendance-rules/setup";
import { PROSE } from "@/lib/page-frame";
import { dayInWords } from "@/lib/school/dates";
import { shownSession } from "@/lib/school/sessions";
import { readData } from "@/lib/supabase/read-guard";
import { createClient } from "@/lib/supabase/server";
import { DEFAULT_TERMS } from "@/lib/terms";
import { ADMIN_COPY } from "../copy";
import { isAdminOf, requireAdminSchool } from "../guard";
import { schoolWords } from "../school-words";
import SessionSwitcher from "../ui/SessionSwitcher";
import { attendanceRulesCopy } from "./copy";
import RulesManager, { type ClassRules, type RuleView } from "./RulesManager";

// School set-up › Attendance rules (docs/attendance-rules.md): for each Class
// in one school year (?session=), the board's rule and the school's own, with
// CBSE's rule proposed for Classes 10 and 12 at a CBSE school and last school
// year's rules proposed again. A line below its board's is said beside it,
// never refused (audit F-158). Changes are made by the client component
// through app/actions/setup-attendance-rules.ts; this server page only reads.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ school: string }>;
}): Promise<Metadata> {
  const { school } = await params;
  return {
    title: (await isAdminOf(school)) ? ADMIN_COPY.titles.forArea(attendanceRulesCopy(DEFAULT_TERMS).title) : ADMIN_COPY.titles.refused,
  };
}

type RuleRow = {
  id: string;
  class_level_id: string;
  set_by: string;
  min_percent: number;
  counted_until: string | null;
  close_days: number;
  source: string | null;
};

const RULE_COLUMNS = "id, class_level_id, set_by, min_percent, counted_until, close_days, source";

export default async function AttendanceRulesPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ session?: string | string[] }>;
}) {
  const { school } = await params;
  const { session: asked } = await searchParams;
  const found = await requireAdminSchool(school);
  const { terms } = await schoolWords(found.id);
  const copy = attendanceRulesCopy(terms);
  const supabase = await createClient();

  // Plain queries, no embeds: schools and academic_sessions point at each
  // other both ways, which PostgREST cannot tell apart.
  const [sessionsRes, schoolRes, classesRes] = await Promise.all([
    supabase
      .from("academic_sessions")
      .select("id, name, starts_on, ends_on")
      .eq("school_id", found.id)
      .order("starts_on", { ascending: false }),
    supabase.from("schools").select("current_session_id, board").eq("id", found.id).maybeSingle(),
    supabase
      .from("class_levels")
      .select("id, name, sort_order, standard_level")
      .eq("school_id", found.id)
      .order("sort_order"),
  ]);
  const sessions = (readData(sessionsRes) ?? []).map((s) => ({ id: s.id, name: s.name, startsOn: s.starts_on, endsOn: s.ends_on }));
  const schoolRow = readData(schoolRes);
  const currentId = schoolRow?.current_session_id ?? null;
  const board = schoolRow?.board ?? null;
  const classes = readData(classesRes) ?? [];
  const shown = shownSession(sessions, currentId, asked);

  const header = (
    <>
      <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{copy.title}</h1>
      <p className={`mt-4 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{copy.intro}</p>
      <p className={`mt-3 text-muted text-[15px] leading-[1.55] ${PROSE}`}>{copy.countNote}</p>
    </>
  );

  if (!shown || classes.length === 0) {
    const missing = !shown
      ? { body: copy.noSession.body, link: copy.noSession.link, href: `/${found.slug}/admin/session` }
      : { body: copy.noClasses.body, link: copy.noClasses.link, href: `/${found.slug}/admin/classes` };
    return (
      <div>
        {header}
        <p className={`mt-8 text-[18px] leading-[1.55] text-text ${PROSE}`}>
          {missing.body}{" "}
          <Link href={missing.href} className="underline underline-offset-4">
            {missing.link}
          </Link>
        </p>
      </div>
    );
  }

  // The school year before the one shown, for last year's rules.
  const before = sessions.filter((s) => s.startsOn < shown.startsOn).sort((a, b) => b.startsOn.localeCompare(a.startsOn))[0] ?? null;
  const [rulesRes, beforeRes] = await Promise.all([
    supabase.from("attendance_rules").select(RULE_COLUMNS).eq("school_id", found.id).eq("session_id", shown.id).is("removed_at", null),
    before
      ? supabase.from("attendance_rules").select(RULE_COLUMNS).eq("school_id", found.id).eq("session_id", before.id).is("removed_at", null)
      : Promise.resolve(null),
  ]);
  const rules: RuleRow[] = readData(rulesRes) ?? [];
  const lastYear: RuleRow[] = beforeRes ? (readData(beforeRes) ?? []) : [];
  const ruleOf = (list: RuleRow[], classLevelId: string, kind: "board" | "school") =>
    list.find((r) => r.class_level_id === classLevelId && r.set_by === kind) ?? null;
  // A line below its board's saves, and is pointed out beside it (audit F-158).
  const view = (r: RuleRow | null, standardLevel: number | null, boardPercent: number | null): RuleView | null =>
    r
      ? {
          id: r.id,
          minPercent: r.min_percent,
          countedUntil: r.counted_until,
          untilWords: r.counted_until ? (dayInWords(r.counted_until) ?? r.counted_until) : null,
          closeDays: r.close_days,
          source: r.source,
          belowBoard: boardGap({
            setBy: r.set_by === "board" ? "board" : "school",
            minPercent: r.min_percent,
            standardLevel,
            board,
            boardPercent,
          }),
        }
      : null;
  const carried = (r: RuleRow | null): RuleDraft | null =>
    r
      ? carriedProposal(
          { minPercent: r.min_percent, countedUntil: r.counted_until, closeDays: r.close_days, source: r.source },
          shown,
        )
      : null;

  const rows: ClassRules[] = classes.map((c) => {
    const boardRule = ruleOf(rules, c.id, "board");
    const schoolRule = ruleOf(rules, c.id, "school");
    const cbse = cbseProposal(c.standard_level, board, shown);
    const boardBefore = carried(ruleOf(lastYear, c.id, "board"));
    const schoolBefore = carried(ruleOf(lastYear, c.id, "school"));
    return {
      classLevelId: c.id,
      name: c.name,
      board: view(boardRule, c.standard_level, null),
      school: view(schoolRule, c.standard_level, boardRule?.min_percent ?? null),
      // Last year's rule first: it is what this school chose. CBSE's rule
      // where there is none.
      proposals: {
        board: boardRule ? null : boardBefore ? { kind: "carried", draft: boardBefore } : cbse ? { kind: "cbse", draft: cbse } : null,
        school: schoolRule || !schoolBefore ? null : { kind: "carried", draft: schoolBefore },
      },
    };
  });

  return (
    <div>
      {header}
      <SessionSwitcher
        sessions={sessions}
        shownId={shown.id}
        currentId={currentId}
        basePath={`/${found.slug}/admin/attendance`}
        label={copy.sessionLabel}
        currentMark={copy.currentMark}
        className="mt-8"
      />
      <RulesManager
        key={shown.id}
        school={found.slug}
        terms={terms}
        session={{
          id: shown.id,
          name: shown.name,
          startsOn: shown.startsOn,
          endsOn: shown.endsOn,
          fromWords: dayInWords(shown.startsOn) ?? shown.startsOn,
          toWords: dayInWords(shown.endsOn) ?? shown.endsOn,
        }}
        rows={rows}
      />
    </div>
  );
}
