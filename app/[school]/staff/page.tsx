// People (Harsh's answer (a), 14 December 2026, and his name for it the same
// day): in every employee's side menu, the school's staff today by name, each opening that person's page
// (./[staffId]/page.tsx), which every employee may read (Harsh's decision 4 of
// 14 December 2026). A name and a post title only (lib/staff-page/list.ts).
//
// Each name is a plain link that loads the page afresh, as on Students: a
// Next.js <Link> from a long list can leave Next.js 15.5 stuck on the old page
// (#252). The [school] layout above has already turned away anyone not of the
// school.

import { notFound } from "next/navigation";
import { todayInIndia } from "@/lib/attendance/register";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { staffForPage } from "@/lib/school/staff-actor";
import { STAFF_LIST_WORDS as W } from "@/lib/staff-page/list";
import { readStaffList } from "@/lib/staff-page/read";

export const metadata = { title: W.title };

export default async function StaffList({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const actor = await staffForPage(school);
  if (!actor) notFound();
  const people = await readStaffList(actor.supabase, actor.schoolId, todayInIndia());

  return (
    <section className={`${PAGE_GUTTER} py-12 md:py-16`}>
      <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{W.heading}</h1>
      <p className={`mt-3 text-[17px] leading-[1.55] text-muted ${PROSE}`}>{W.lead}</p>
      {people.length > 0 ? (
        <>
          <p className="mt-6 text-[15px] text-muted">{W.count(people.length)}</p>
          <ul aria-label={W.heading} className="mt-3 grid grid-cols-1 gap-x-8 md:grid-cols-2 xl:grid-cols-3">
            {people.map((p) => (
              <li key={p.id} className="border-b border-border">
                <a
                  href={`/${school}/staff/${p.id}`}
                  className="flex min-h-[44px] items-baseline gap-2 py-2.5 text-[17px] text-text hover:text-primary focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
                >
                  <span className="font-medium">{p.name}</span>
                  {p.id === actor.staffId ? <span className="text-[15px] text-muted">({W.you})</span> : null}
                  {p.post ? <span className="text-[15px] text-muted">{p.post}</span> : null}
                </a>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="mt-6 text-[17px] text-muted">{W.none}</p>
      )}
    </section>
  );
}
