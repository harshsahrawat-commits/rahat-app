import type { Metadata } from "next";
import RefusalView from "@/components/app/RefusalView";
import { PAGE_GUTTER } from "@/lib/page-frame";
import { isAdminRole } from "@/lib/roles";
import { refusalWords } from "@/lib/school/refusal";
import { signedInAs } from "@/lib/school/signed-in-as";
import { schoolBySlug, staffRoleIn } from "@/lib/supabase/access";
import { createClient } from "@/lib/supabase/server";
import AdminRail from "./AdminRail";
import { ADMIN_COPY, setUpGroups } from "./copy";
import { isAdminOf } from "./guard";
import { schoolWords } from "./school-words";

// The tab says what the body shows: the set-up area for its admin, and "Not
// for you" for the school's other staff (the body says who the area is for,
// #228). For someone not of this school the [school] layout above decides.
// A page beneath sets its own title for its admin only, so this one stands
// for everyone else.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ school: string }>;
}): Promise<Metadata> {
  const { school } = await params;
  if (!(await schoolBySlug(school))) return {};
  return {
    title: (await isAdminOf(school)) ? ADMIN_COPY.titles.area : ADMIN_COPY.titles.refused,
  };
}

// The admin's control centre (docs/school-architecture.md, part 10): a list of
// the set-up's areas on the left and the chosen part beside it, across the
// whole width of the screen. The [school] layout above supplies the side menu
// and <main>, and has already turned away anyone who is not of this school.
// The list's words follow the school's own words for Class and Section.
//
// The school's other staff are told the area is the admin's, and who they are
// signed in as (#228, the owner, 3 October 2026), instead of "This page
// doesn't exist". The refusal is returned, never thrown: see
// app/[school]/layout.tsx. Each page beneath still checks with
// requireAdminSchool(), because Next builds a page whether or not its layout
// renders it.
export default async function AdminLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ school: string }>;
}) {
  const { school } = await params;
  const found = await schoolBySlug(school);
  if (!found) return null;
  if (!isAdminRole(await staffRoleIn(found.id))) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    const who = user ? await signedInAs(supabase, user.id, found.id) : ({ as: "unknown" } as const);
    return <RefusalView words={refusalWords({ why: "admin_only" }, who)} />;
  }
  const { terms } = await schoolWords(found.id);
  const groups = setUpGroups(terms).map((g) => ({
    title: g.title,
    areas: g.areas.map((a) => ({ slug: a.slug, title: a.title })),
  }));

  return (
    <div className={`${PAGE_GUTTER} py-8 sm:py-12`}>
      {/* One column while a page needs the whole screen and its list is set aside (components/app/wide-page.ts). */}
      <div className="lg:grid lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-14 2xl:grid-cols-[280px_minmax(0,1fr)] 2xl:gap-20 lg:[html[data-wide-page]_&]:grid-cols-1">
        <AdminRail school={found.slug} groups={groups} />
        {/* A container: a page splits into columns by the room it has, not by the
            window's width, so it stays readable with the Rahat panel open (#649). */}
        <div className="@container mt-8 lg:mt-0 min-w-0 [html[data-wide-page]_&]:mt-0">{children}</div>
      </div>
    </div>
  );
}
