import type { Metadata } from "next";
import Link from "next/link";
import { PROSE } from "@/lib/page-frame";
import { createClient } from "@/lib/supabase/server";
import { DEFAULT_TERMS } from "@/lib/terms";
import { ADMIN_COPY } from "../copy";
import { isAdminOf, requireAdminSchool } from "../guard";
import { schoolWords } from "../school-words";
import { todayInIndia } from "../subjects/logic";
import { departmentsCopy } from "./copy";
import DepartmentsManager from "./DepartmentsManager";
import { readDepartmentsPage } from "./read";

// School set-up › Departments (docs/departments.md, "The Departments page"):
// the school's work departments, which the admin keeps on the cards below,
// and the subject departments, which fill themselves from who teaches what
// and are only shown here. Changes are made by the client component through
// app/actions/setup-departments.ts; this server page only reads.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ school: string }>;
}): Promise<Metadata> {
  const { school } = await params;
  return {
    title: (await isAdminOf(school)) ? ADMIN_COPY.titles.forArea(departmentsCopy(DEFAULT_TERMS).title) : ADMIN_COPY.titles.refused,
  };
}

const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight";
const LINK = "text-text underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-muted";

export default async function DepartmentsSetupPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const found = await requireAdminSchool(school);
  const { terms } = await schoolWords(found.id);
  const copy = departmentsCopy(terms);
  const supabase = await createClient();
  const today = todayInIndia();
  const { departments, staff, subjects } = await readDepartmentsPage(supabase, found.id, today);

  return (
    <div>
      <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{copy.title}</h1>
      <p className={`mt-4 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{copy.intro}</p>

      <DepartmentsManager school={found.slug} terms={terms} departments={departments} staff={staff} today={today} />

      <section aria-labelledby="subject-departments" className="mt-14">
        <h2 id="subject-departments" className={H2}>
          {copy.subjects.heading}
        </h2>
        <p className={`mt-3 text-[15px] leading-[1.55] text-muted ${PROSE}`}>{copy.subjects.intro}</p>
        {subjects.length === 0 ? (
          <p className="mt-4 text-[15px] leading-[1.55] text-text">{copy.subjects.none}</p>
        ) : (
          <ul
            aria-label={copy.subjects.listLabel}
            className="mt-4 grid gap-x-10 divide-y divide-border rounded-md border border-border bg-bg @min-[60rem]:grid-cols-2 @min-[60rem]:divide-y-0"
          >
            {subjects.map((s) => (
              <li key={s.subjectId} className="min-w-0 px-4 py-3 text-[15px] leading-[1.55]">
                <p className="font-medium text-text">{s.subject}</p>
                <p className="text-muted">{s.heads.length > 0 ? copy.subjects.head(s.heads) : copy.subjects.noHead}</p>
                <p className="text-muted">
                  {s.members.length > 0 ? copy.subjects.members(s.members.join(", ")) : copy.subjects.nobodyElse}
                </p>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-[15px]">
          <Link href={`/${found.slug}/admin/teaching`} className={LINK}>
            {copy.subjects.teaching}
          </Link>
          <Link href={`/${found.slug}/admin/staff`} className={LINK}>
            {copy.subjects.staffPage}
          </Link>
        </p>
      </section>
    </div>
  );
}
