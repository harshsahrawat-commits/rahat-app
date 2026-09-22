import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PROSE } from "@/lib/page-frame";
import { ADMIN_COPY, findArea } from "../copy";
import { isAdminOf, requireAdminSchool } from "../guard";

// One page stands in for every set-up area that is not built yet. When a step
// builds an area, it adds its own folder (for example admin/session/), and
// Next serves that folder instead of this page.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ school: string; area: string }>;
}): Promise<Metadata> {
  const { school, area } = await params;
  const found = findArea(area);
  if (!found || !(await isAdminOf(school))) return { title: ADMIN_COPY.titles.notFound };
  return { title: ADMIN_COPY.titles.forArea(found.title) };
}

export default async function SetUpAreaPage({
  params,
}: {
  params: Promise<{ school: string; area: string }>;
}) {
  const { school, area } = await params;
  const found = await requireAdminSchool(school);
  const setUpArea = findArea(area);
  if (!setUpArea) notFound();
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
