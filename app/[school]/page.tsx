/**
 * The staff home page. Since step 5a it says, in plain words, what the
 * signed-in person holds today, from the records step 4b keeps: the Sections
 * they are Class teacher or co-class teacher of, and the teaching groups they
 * teach. The old one-subject classes are gone (docs/school-architecture.md,
 * part 15), and with them the "Add your first class" page and the tour
 * (#80; the owner's decision of 23 September 2026 is a plain page with no
 * tour, #81). Step 5b links each line to its Section and group pages.
 */

import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import { currentSchoolId } from "@/lib/supabase/access";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { sectionLabel } from "@/lib/school/labels";
import { istToday } from "@/lib/dates";
import { readSchoolSettings } from "@/lib/settings/read";
import { termsFor } from "@/lib/terms";
import { homeCopy } from "./home-copy";

type ClassNames = { name: string; short_name: string } | null;
type SectionNames = { name: string | null; class_levels: ClassNames } | null;

function labelOf(section: SectionNames): string | null {
  if (!section?.class_levels) return null;
  return sectionLabel(
    { name: section.class_levels.name, shortName: section.class_levels.short_name },
    section.name,
  );
}

export default async function DashboardPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  // The layout already sends a signed-out visitor to sign in.
  if (!user) return null;

  const schoolId = await currentSchoolId();
  if (!schoolId) notFound();

  const t = istToday();
  const today = `${t.year}-${String(t.month).padStart(2, "0")}-${String(t.day).padStart(2, "0")}`;
  // Current today: started, and not ended before today (valid_to is the last day).
  const currentToday = `valid_to.is.null,valid_to.gte.${today}`;

  const staff = readData(
    await supabase
      .from("staff")
      .select("id, full_name")
      .eq("school_id", schoolId)
      .eq("user_id", user.id)
      .maybeSingle(),
  );
  if (!staff) notFound();

  const [settings, responsibilities, teaching] = await Promise.all([
    readSchoolSettings(supabase, schoolId),
    supabase
      .from("responsibility_assignments")
      .select("id, code, sections(name, class_levels(name, short_name))")
      .eq("school_id", schoolId)
      .eq("staff_id", staff.id)
      .in("code", ["class_teacher", "co_class_teacher"])
      .lte("valid_from", today)
      .or(currentToday)
      .order("valid_from", { ascending: true }),
    supabase
      .from("teaching_assignments")
      .select(
        "id, teaching_groups(kind, name, closed_on, subjects(name), teaching_group_sections(sections(name, class_levels(name, short_name))))",
      )
      .eq("school_id", schoolId)
      .eq("staff_id", staff.id)
      .lte("valid_from", today)
      .or(currentToday)
      .order("valid_from", { ascending: true }),
  ]);

  const words = homeCopy(termsFor(settings));

  const classTeacherOf = (readData(responsibilities) ?? [])
    .map((r) => ({
      id: r.id,
      label: labelOf(r.sections),
      co: r.code === "co_class_teacher",
    }))
    .filter((r): r is { id: string; label: string; co: boolean } => r.label !== null);

  const teaches = (readData(teaching) ?? [])
    .map((a) => {
      const g = a.teaching_groups;
      if (!g || g.closed_on) return null;
      const subject = g.subjects?.name ?? "";
      const sections = (g.teaching_group_sections ?? [])
        .map((gs) => labelOf(gs.sections))
        .filter((l): l is string => l !== null)
        .sort();
      return {
        id: a.id,
        label: g.kind === "custom" && g.name ? words.customGroup(g.name, subject) : words.wholeGroup(subject, sections),
      };
    })
    .filter((x): x is { id: string; label: string } => x !== null);

  return (
    <section className={`${PAGE_GUTTER} py-12 md:py-16`}>
      <h1 className="font-heading font-semibold text-text text-[32px] md:text-[40px] leading-[1.15] tracking-tight">
        {words.title(staff.full_name)}
      </h1>

      {classTeacherOf.length === 0 && teaches.length === 0 ? (
        <p className={`mt-6 text-muted text-[17px] md:text-[18px] leading-[1.55] ${PROSE}`}>{words.nothingYet}</p>
      ) : (
        <div className="mt-10 grid grid-cols-1 lg:grid-cols-2 gap-10">
          {classTeacherOf.length > 0 ? (
            <div>
              <h2 className="font-heading font-semibold text-text text-[22px]">{words.classTeacherHeading}</h2>
              <ul className="mt-4 space-y-2 text-text text-[17px]">
                {classTeacherOf.map((r) => (
                  <li key={r.id}>{r.co ? words.coClassTeacherOf(r.label) : words.classTeacherOf(r.label)}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {teaches.length > 0 ? (
            <div>
              <h2 className="font-heading font-semibold text-text text-[22px]">{words.teachHeading}</h2>
              <ul className="mt-4 space-y-2 text-text text-[17px]">
                {teaches.map((g) => (
                  <li key={g.id}>{g.label}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
}
