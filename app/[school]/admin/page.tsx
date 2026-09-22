import Link from "next/link";
import { PROSE } from "@/lib/page-frame";
import { ADMIN_COPY, SET_UP_AREAS } from "./copy";
import { requireAdminSchool } from "./guard";

// Overview: what a school sets up in Rahat, in the order it is done. In step 2
// of the school rebuild nothing can be set up yet, so every item says so
// honestly; steps 3 and 4 turn each one into a real page.
export default async function AdminOverview({
  params,
}: {
  params: Promise<{ school: string }>;
}) {
  const { school } = await params;
  const found = await requireAdminSchool(school);
  const copy = ADMIN_COPY.overview;

  return (
    <div>
      <h1 className="font-heading font-semibold text-text text-[30px] sm:text-[36px] leading-[1.15] tracking-tight">
        {copy.title}
      </h1>
      <p className={`mt-4 text-muted text-[17px] sm:text-[18px] leading-[1.55] ${PROSE}`}>
        {copy.intro}
      </p>

      <h2 className="mt-12 font-heading font-semibold text-text text-[22px] sm:text-[24px] leading-[1.2] tracking-tight">
        {copy.listTitle}
      </h2>
      <ol className="mt-5 grid grid-cols-[repeat(auto-fill,minmax(min(100%,320px),1fr))] gap-3">
        {SET_UP_AREAS.map((area, i) => (
          <li key={area.slug}>
            <Link
              href={`/${found.slug}/admin/${area.slug}`}
              className="group flex h-full flex-col bg-surface border border-border rounded-md px-5 py-4 hover:border-muted/50 transition-colors"
            >
              <span className="font-mono text-[12px] text-muted uppercase tracking-[0.08em]">
                {copy.stepLabel(i + 1)}
              </span>
              <span className="mt-1 font-heading font-semibold text-text text-[18px] sm:text-[20px] leading-[1.25] group-hover:underline underline-offset-4 decoration-muted">
                {area.title}
              </span>
              <span className="mt-2 text-muted text-[15px] leading-[1.5]">{area.summary}</span>
              <span className="mt-4 text-muted text-[14px]">{copy.notReady}</span>
            </Link>
          </li>
        ))}
      </ol>

      <p className={`mt-10 text-muted text-[15px] leading-[1.55] ${PROSE}`}>{copy.note}</p>
    </div>
  );
}
