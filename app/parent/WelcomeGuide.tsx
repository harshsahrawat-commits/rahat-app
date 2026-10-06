"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { fetchGuide } from "./parent-api";
import { childPath, guideParts, uploadedOn, type GuideChild, type GuideSchool, type Loaded } from "./parent-view";
import { useFamily } from "./FamilyGate";
import { PARENT_COPY } from "./copy";
import { PAGE_GUTTER } from "@/lib/page-frame";

/**
 * The school's welcome guide, for a parent (docs/admissions.md, step 11): what
 * the school's admin wrote (timings, the first day, the uniform, whom to
 * contact) and, for each child, their Class teacher and the book list of their
 * Class. It opens by itself once, after the parent says yes to a newly admitted
 * child (ParentHome), and from the menu under the parent's name.
 *
 * One page for the whole family, a school at a time: brothers and sisters at
 * one school share its guide and each has their own book list. Everything
 * arrives through GET /api/parent/guide, like every other parent page.
 *
 * THE PAGE USES THE WHOLE SCREEN (lib/page-frame.ts): the guide on the left,
 * taking the room there is, and the children in a rail of readable width on
 * the right; one column on a phone.
 */
export default function WelcomeGuide() {
  const family = useFamily();
  const [guide, setGuide] = useState<Loaded<GuideSchool[]> | null>(null);

  useEffect(() => {
    let live = true;
    void fetchGuide().then((result) => {
      if (live) setGuide(result);
    });
    return () => {
      live = false;
    };
  }, []);

  const onlyChild = family.total === 1 ? family.children[0] : null;

  return (
    <section className={`${PAGE_GUTTER} py-10 sm:py-14`}>
      {guide === null ? (
        <p role="status" aria-live="polite" className="text-muted text-[17px]">
          {PARENT_COPY.loading}
        </p>
      ) : !guide.ok ? (
        <div className="max-w-[720px]">
          <h1 className="font-heading font-semibold text-text text-[28px] sm:text-[34px] leading-[1.15] tracking-tight">
            {PARENT_COPY.failed.heading}
          </h1>
          {/* The endpoint's own words, unrewritten. */}
          <p className="mt-4 text-muted text-[17px] leading-[1.6]">{guide.error}</p>
        </div>
      ) : (
        <>
          {guide.value.length === 1 ? (
            <h1 className="font-heading font-semibold text-text text-[30px] sm:text-[40px] leading-[1.1] tracking-tight">
              {PARENT_COPY.guide.welcomeTo} {guide.value[0]!.schoolName}.
            </h1>
          ) : (
            <h1 className="font-heading font-semibold text-text text-[30px] sm:text-[40px] leading-[1.1] tracking-tight">
              {PARENT_COPY.guide.heading}
            </h1>
          )}
          <p className="mt-3 text-muted text-[17px] leading-[1.6] max-w-[70ch]">{PARENT_COPY.guide.intro}</p>

          <div className="mt-10 flex flex-col gap-16">
            {guide.value.map((school) => (
              <SchoolGuide key={school.schoolId} school={school} named={guide.value.length > 1} />
            ))}
          </div>
        </>
      )}

      <Link
        href={onlyChild ? childPath(onlyChild.id) : "/parent"}
        className="mt-12 inline-flex items-center justify-center bg-primary text-on-primary font-medium rounded-md transition-colors duration-150 hover:bg-primary-hover min-h-[48px] px-6 text-[16px]"
      >
        {onlyChild ? `${PARENT_COPY.guide.goTo} ${onlyChild.fullName}${PARENT_COPY.guide.childsPage}` : PARENT_COPY.family.home}
      </Link>
    </section>
  );
}

function SchoolGuide({ school, named }: { school: GuideSchool; named: boolean }) {
  const parts = guideParts(school.guide);
  const pages = school.children.flatMap((child) => child.bookList?.pages ?? []);
  return (
    <section aria-label={school.schoolName}>
      {named ? (
        <h2 className="font-heading font-semibold text-text text-[24px] sm:text-[28px] leading-[1.2] tracking-tight">{school.schoolName}</h2>
      ) : null}
      <div className={`${named ? "mt-6" : ""} grid grid-cols-1 gap-12 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-16 2xl:grid-cols-[minmax(0,1fr)_400px] 2xl:gap-24`}>
        <div className="flex flex-col gap-8 min-w-0 max-w-[80ch]">
          {parts.length > 0 ? (
            parts.map((part) => (
              <div key={part.label}>
                <h3 className="font-heading font-semibold text-text text-[21px] leading-[1.3]">{part.label}</h3>
                <p className="mt-2 whitespace-pre-line text-text text-[17px] leading-[1.65] [overflow-wrap:anywhere]">{part.text}</p>
              </div>
            ))
          ) : (
            <p className="text-muted text-[17px] leading-[1.6]">{PARENT_COPY.guide.notWritten}</p>
          )}
        </div>

        <div className="flex flex-col gap-4">
          {school.children.map((child) => (
            <ChildCard key={child.id} child={child} />
          ))}
          {pages.length > 0 ? (
            <p className="text-muted text-[14px] leading-[1.5]">
              {pages.every((p) => p.url) ? PARENT_COPY.guide.linksNote : PARENT_COPY.guide.linksFailed}
            </p>
          ) : null}
        </div>
      </div>
    </section>
  );
}

function ChildCard({ child }: { child: GuideChild }) {
  const uploaded = uploadedOn(child.bookList?.uploadedAt ?? null);
  const pages = child.bookList?.pages ?? [];
  return (
    <div className="bg-surface border border-border rounded-md px-5 py-5">
      <h3 className="font-heading font-semibold text-text text-[20px] leading-[1.25]">{child.fullName}</h3>
      {child.classLabel || child.className ? (
        <p className="mt-1 text-muted text-[15px]">{child.classLabel ?? child.className}</p>
      ) : null}

      <dl className="mt-4 flex flex-col gap-4 text-[16px]">
        {child.classTeacher ? (
          <div>
            <dt className="text-muted text-[14px]">{PARENT_COPY.guide.classTeacher}</dt>
            <dd className="text-text">{child.classTeacher}</dd>
          </div>
        ) : null}
        <div>
          <dt className="text-muted text-[14px]">
            {PARENT_COPY.guide.bookList}
            {child.className ? `, ${child.className}` : ""}
          </dt>
          {pages.length > 0 ? (
            <dd className="flex flex-col gap-1">
              {uploaded ? (
                <span className="text-muted text-[14px]">
                  {PARENT_COPY.guide.uploaded} {uploaded}
                </span>
              ) : null}
              <span className="flex flex-wrap gap-x-5 gap-y-1">
                {pages.map((page) =>
                  page.url ? (
                    <a
                      key={page.n}
                      href={page.url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-text underline underline-offset-4 decoration-1 decoration-muted/60 hover:decoration-text min-h-[44px] inline-flex items-center"
                    >
                      {pages.length === 1 ? PARENT_COPY.guide.open : `${PARENT_COPY.guide.openPage} ${page.n}`}
                    </a>
                  ) : null,
                )}
              </span>
            </dd>
          ) : (
            <dd className="text-muted text-[15px] leading-[1.5]">{PARENT_COPY.guide.noBookList}</dd>
          )}
        </div>
      </dl>
    </div>
  );
}
