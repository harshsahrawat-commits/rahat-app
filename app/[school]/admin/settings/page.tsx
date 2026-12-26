import type { Metadata } from "next";
import { todayInIndia } from "@/lib/attendance/register";
import { PROSE } from "@/lib/page-frame";
import { STANDING_CHECKER } from "@/lib/requests/standing-checks";
import { sectionLabel } from "@/lib/school/labels";
import { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import { DEFAULT_TERMS } from "@/lib/terms";
import { ADMIN_COPY } from "../copy";
import { isAdminOf, requireAdminSchool } from "../guard";
import { schoolWords } from "../school-words";
import { settingsCopy } from "./copy";
import SettingsManager from "./SettingsManager";

// Settings (docs/school-architecture.md, part 10): the school's details (its
// name, board, UDISE code and affiliation number), then its word for Class, its word for Section,
// its pass mark, Messages' two settings (whom parents may write to, and how
// long a teacher's answer may be given again), and whom families ask about
// their child's data (docs/parents-consent.md), each a small form of its
// own. This server page only reads; the client component saves.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ school: string }>;
}): Promise<Metadata> {
  const { school } = await params;
  return {
    title: (await isAdminOf(school))
      ? ADMIN_COPY.titles.forArea(settingsCopy(DEFAULT_TERMS).title)
      : ADMIN_COPY.titles.refused,
  };
}

export default async function SettingsPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const found = await requireAdminSchool(school);
  const { settings, terms } = await schoolWords(found.id);
  const copy = settingsCopy(terms);
  const supabase = await createClient();

  const [schoolRes, classesRes, sectionRes, contactRes, staffRes] = await Promise.all([
    supabase.from("schools").select("name, board, udise_code, affiliation_no").eq("id", found.id).maybeSingle(),
    // The Classes' names, in the school's order: the word card offers to
    // rename those named with the old word, and shows the first and last.
    supabase
      .from("class_levels")
      .select("id, name, short_name")
      .eq("school_id", found.id)
      .order("sort_order")
      .order("name"),
    // One of the school's own Section labels, for the Section card's example.
    supabase
      .from("sections")
      .select("class_level_id, name")
      .eq("school_id", found.id)
      .not("name", "is", null)
      .order("created_at")
      .limit(1),
    // Whom families ask about their child's data, and everyone the admin may choose.
    supabase.from("family_consent_contacts").select("staff_id, phone, email").eq("school_id", found.id).maybeSingle(),
    supabase.from("staff").select("id, full_name, left_on").eq("school_id", found.id).order("full_name"),
  ]);
  const details = readData(schoolRes);
  const classes = readData(classesRes) ?? [];
  const named = (readData(sectionRes) ?? [])[0];
  const itsClass = named ? classes.find((c) => c.id === named.class_level_id) : undefined;
  const contact = readData(contactRes);
  const staff = readData(staffRes) ?? [];
  const today = todayInIndia();
  const worksHere = (leftOn: string | null) => leftOn === null || leftOn >= today;
  const chosen = contact ? staff.find((s) => s.id === contact.staff_id) : undefined;
  const exampleLabel =
    named && itsClass ? sectionLabel({ name: itsClass.name, shortName: itsClass.short_name }, named.name) : null;

  return (
    <div>
      <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">
        {copy.title}
      </h1>
      <p className={`mt-4 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{copy.intro}</p>
      <SettingsManager
        school={found.slug}
        details={{ name: details?.name ?? "", board: details?.board ?? "", udise: details?.udise_code ?? "", affiliation: details?.affiliation_no ?? "" }}
        settings={settings}
        terms={terms}
        classes={classes.map((c) => ({ id: c.id, name: c.name }))}
        exampleLabel={exampleLabel}
        answersGivenAgain={STANDING_CHECKER !== "off"}
        familyContact={
          contact && chosen
            ? { staffId: chosen.id, name: chosen.full_name ?? "", phone: contact.phone ?? "", email: contact.email ?? "", left: !worksHere(chosen.left_on) }
            : null
        }
        people={staff.filter((s) => worksHere(s.left_on) && s.full_name?.trim()).map((s) => ({ id: s.id, name: s.full_name!.trim() }))}
      />
    </div>
  );
}
