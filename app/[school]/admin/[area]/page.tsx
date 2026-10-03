import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PROSE } from "@/lib/page-frame";
import { DEFAULT_TERMS } from "@/lib/terms";
import { ADMIN_COPY, findArea } from "../copy";
import { isAdminOf, requireAdminSchool } from "../guard";
import { schoolWords } from "../school-words";

// One page stands in for every set-up area that is not built yet. Since step
// 4b every area is built, so today it answers only "not found"; it stays for
// the next area to be added. A built area has its own folder (admin/session/
// and the rest), which Next serves instead of this page.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ school: string; area: string }>;
}): Promise<Metadata> {
  const { school, area } = await params;
  // The areas served here have titles without the school's words for Class
  // and Section, so the defaults give the same tab title.
  const found = findArea(area, DEFAULT_TERMS);
  if (!(await isAdminOf(school))) return {};
  if (!found || found.ready) return { title: ADMIN_COPY.titles.notFound };
  return { title: ADMIN_COPY.titles.forArea(found.title) };
}

export default async function SetUpAreaPage({
  params,
}: {
  params: Promise<{ school: string; area: string }>;
}) {
  const { school, area } = await params;
  const found = await requireAdminSchool(school);
  const { terms } = await schoolWords(found.id);
  const setUpArea = findArea(area, terms);
  // A built area is served by its own folder; reaching it here means the
  // address was not one of its pages.
  if (!setUpArea || setUpArea.ready) notFound();
  const copy = ADMIN_COPY.area;

  return (
    <div>
      <h1 className="font-heading font-semibold text-text text-[30px] sm:text-[36px] leading-[1.15] tracking-tight">
        {setUpArea.title}
      </h1>
      <p className={`mt-4 text-muted text-[17px] sm:text-[18px] leading-[1.55] ${PROSE}`}>
        {setUpArea.summary}
      </p>

      <div className={`mt-10 bg-surface border border-border rounded-md p-6 sm:p-8 ${PROSE}`}>
        <h2 className="font-heading font-semibold text-text text-[18px] sm:text-[20px]">
          {copy.notReadyTitle}
        </h2>
        <p className="mt-3 text-muted text-[15px] leading-[1.55]">{copy.notReadyBody}</p>
      </div>

      <p className="mt-8">
        <Link
          href={`/${found.slug}/admin`}
          className="text-muted hover:text-text underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-muted text-[14px]"
        >
          {copy.back}
        </Link>
      </p>
    </div>
  );
}
