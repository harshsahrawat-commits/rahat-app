import type { Metadata } from "next";
import { PAGE_GUTTER } from "@/lib/page-frame";
import AdminRail from "./AdminRail";
import { ADMIN_COPY, setUpAreas } from "./copy";
import { isAdminOf, requireAdminSchool } from "./guard";
import { schoolWords } from "./school-words";

// The tab says what the body shows: the set-up area for its admin, and the
// not-found title for anyone else (the body is the not-found view for them).
export async function generateMetadata({
  params,
}: {
  params: Promise<{ school: string }>;
}): Promise<Metadata> {
  const { school } = await params;
  return {
    title: (await isAdminOf(school)) ? ADMIN_COPY.titles.area : ADMIN_COPY.titles.notFound,
  };
}

// The admin's control centre (docs/school-architecture.md, part 10): a menu on
// the left and the chosen part of the set-up beside it, across the whole width
// of the screen. The [school] layout above supplies the header and <main>. The
// menu's words follow the school's own words for Class and Section.
export default async function AdminLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ school: string }>;
}) {
  const { school } = await params;
  const found = await requireAdminSchool(school);
  const { terms } = await schoolWords(found.id);
  const areas = setUpAreas(terms).map((a) => ({ slug: a.slug, title: a.title }));

  return (
    <div className={`${PAGE_GUTTER} py-8 sm:py-12`}>
      <div className="lg:grid lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-14 2xl:grid-cols-[280px_minmax(0,1fr)] 2xl:gap-20">
        <AdminRail school={found.slug} areas={areas} />
        <div className="mt-8 lg:mt-0 min-w-0">{children}</div>
      </div>
    </div>
  );
}
