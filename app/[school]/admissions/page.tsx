import Link from "next/link";
import { notFound } from "next/navigation";
import MoveOn from "@/components/app/MoveOn";
import RefusalView from "@/components/app/RefusalView";
import RememberChoice from "@/components/app/RememberChoice";
import {
  childName,
  filtersFrom,
  inScope,
  likelyDuplicates,
  readApplications,
  receivedAt,
  shownStatuses,
  statusCounts,
  type Status,
} from "@/lib/admissions/applications";
import { screensAdapt } from "@/lib/habits/adapts";
import { CONTROLS, readChoice } from "@/lib/habits/choices";
import { PAGE_GUTTER } from "@/lib/page-frame";
import { can } from "@/lib/permissions/check";
import { isAdminRole } from "@/lib/roles";
import { refusalWords } from "@/lib/school/refusal";
import { signedInAs } from "@/lib/school/signed-in-as";
import { staffForPage } from "@/lib/school/staff-actor";
import { readSchoolSettings } from "@/lib/settings/read";
import { readData } from "@/lib/supabase/read-guard";
import { termsFor } from "@/lib/terms";
import { applicationsCopy } from "./copy";
import ListFilters from "./ListFilters";
import { addressChooses, applicationsHref, filtersValue, hasFilter, rememberedFilters } from "./remembered-filters";

export const metadata = { title: "Applications — Rahat" };

/**
 * The office's list of applications (docs/admissions.md, step 6): every
 * application and waiting-list entry from the school's QR form, newest first,
 * filtered by session, Class and status (in the address: ?session=, ?class=,
 * ?status=). Each line shows the child, the Class and session, when it came
 * in, its status, the main contact, how many documents arrived and the
 * reference, with "Possible duplicate" when another application has the same
 * name and date of birth, and "Outside the age rule" when the form warned.
 * The child's name opens the application's page (step 7). What "Admissions"
 * in the header opens.
 *
 * For the school's admin and whoever holds "admit children" (pupils.admit),
 * the only people row-level security lets read applications. The school is
 * the one in the address (#34).
 *
 * The filters are remembered (habits, capability 4): opened with none in the
 * address, the list shows the person's last ones, and "Clear filters" goes
 * to the whole list (?all=1), which also resets them (./remembered-filters.ts).
 */
export default async function ApplicationsPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ session?: string | string[]; class?: string | string[]; status?: string | string[]; all?: string | string[] }>;
}) {
  const { school } = await params;
  const asked = await searchParams;
  const filters = filtersFrom(asked);
  const actor = await staffForPage(school);
  if (!actor) notFound();

  if (!isAdminRole(actor.role) && !can(actor, "pupils.admit")) {
    const {
      data: { user },
    } = await actor.supabase.auth.getUser();
    const who = user ? await signedInAs(actor.supabase, user.id, actor.schoolId) : ({ as: "unknown" } as const);
    return <RefusalView words={refusalWords({ why: "admissions_only" }, who)} />;
  }

  const { supabase, schoolId } = actor;
  // The person's last filters are kept and used, but never the admin's, whose screens Rahat does not arrange
  // (audit F-254, lib/habits/adapts.ts).
  const adapts = screensAdapt(actor.role);
  const [settings, applications, sessionRows, classRows, remembered] = await Promise.all([
    readSchoolSettings(supabase, schoolId),
    readApplications(supabase, schoolId),
    supabase.from("academic_sessions").select("id, name, starts_on").eq("school_id", schoolId).order("starts_on", { ascending: false }),
    supabase.from("class_levels").select("id, name, sort_order").eq("school_id", schoolId).order("sort_order"),
    adapts ? readChoice(supabase, schoolId, CONTROLS.applicationsFilters) : null,
  ]);
  const copy = applicationsCopy(termsFor(settings));
  const sessions = readData(sessionRows) ?? [];
  const classes = readData(classRows) ?? [];
  // Opened with no filter in the address: the person's last filters, if any
  // of them still applies.
  if (!addressChooses(asked)) {
    const last = rememberedFilters(
      remembered,
      sessions.map((s) => s.id),
      classes.map((c) => c.id),
    );
    if (last) return <MoveOn href={applicationsHref(school, last)} />;
  }
  const sessionName = new Map(sessions.map((s) => [s.id, s.name]));
  const className = new Map(classes.map((c) => [c.id, c.name]));

  const scoped = inScope(applications, filters);
  const counts = statusCounts(scoped);
  const shown = filters.status ? scoped.filter((r) => r.status === filters.status) : scoped;
  const duplicates = likelyDuplicates(applications);

  const linkFor = (status: Status | null) => applicationsHref(school, { ...filters, status });
  const showAll = applicationsHref(school, { session: null, klass: null, status: null });
  const chip = (active: boolean) =>
    `inline-flex min-h-[40px] items-center gap-2 rounded-md border px-3 py-1.5 text-[15px] transition-colors ${
      active ? "border-text bg-text text-bg" : "border-edge bg-bg text-text hover:border-muted"
    }`;

  return (
    <section className={`${PAGE_GUTTER} py-12 md:py-16`}>
      {adapts ? (
        <RememberChoice schoolId={schoolId} control={CONTROLS.applicationsFilters} value={filtersValue(filters)} remembered={remembered} />
      ) : null}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">
            {copy.title}
          </h1>
          <p className="mt-2 text-muted text-[18px] leading-[1.55]">{copy.intro}</p>
        </div>
        <nav className="flex flex-wrap gap-x-6 gap-y-2 text-[18px]">
          <Link href={`/${school}/admissions/settings`} className="text-text underline underline-offset-4 decoration-muted/60 hover:decoration-text">
            {copy.settings}
          </Link>
          <Link href={`/${school}/admissions/poster`} className="text-text underline underline-offset-4 decoration-muted/60 hover:decoration-text">
            {copy.poster}
          </Link>
        </nav>
      </div>

      {applications.length === 0 ? (
        <p className="mt-10 text-text text-[18px]">{copy.empty}</p>
      ) : (
        <>
          <div className="mt-8 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
            <ListFilters
              sessions={sessions.map((s) => ({ id: s.id, name: s.name }))}
              classes={classes.map((c) => ({ id: c.id, name: c.name }))}
              labels={copy.filters}
            />
            <nav aria-label={copy.filters.status} className="flex flex-wrap gap-2">
              <Link href={linkFor(null)} className={chip(filters.status === null)} aria-current={filters.status === null ? "page" : undefined}>
                {copy.filters.all} <span className="tabular-nums opacity-80">{scoped.length}</span>
              </Link>
              {shownStatuses(counts).map((s) => (
                <Link key={s} href={linkFor(s)} className={chip(filters.status === s)} aria-current={filters.status === s ? "page" : undefined}>
                  {copy.statuses[s]} <span className="tabular-nums opacity-80">{counts[s]}</span>
                </Link>
              ))}
            </nav>
          </div>

          <p className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-1 text-muted text-[15px]">
            <span>{copy.count(shown.length, applications.length)}</span>
            {hasFilter(filters) ? (
              <Link href={showAll} className="text-text underline underline-offset-4 decoration-muted/60 hover:decoration-text">
                {copy.clearFilters}
              </Link>
            ) : null}
          </p>

          {shown.length === 0 ? (
            <p className="mt-4 text-text text-[18px]">
              {copy.noneMatch}{" "}
              <Link href={showAll} className="underline underline-offset-4 decoration-muted/60">
                {copy.showAll}
              </Link>
            </p>
          ) : (
            <div className="mt-3 overflow-x-auto rounded-md border border-border">
              <table className="w-full min-w-[960px] border-collapse text-left text-[15px]">
                <thead className="bg-surface text-[15px] uppercase tracking-[0.06em] text-muted">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-medium">{copy.columns.child}</th>
                    <th scope="col" className="px-4 py-3 font-medium">{copy.columns.klass}</th>
                    <th scope="col" className="px-4 py-3 font-medium">{copy.columns.received}</th>
                    <th scope="col" className="px-4 py-3 font-medium">{copy.columns.status}</th>
                    <th scope="col" className="px-4 py-3 font-medium">{copy.columns.contact}</th>
                    <th scope="col" className="px-4 py-3 font-medium">{copy.columns.documents}</th>
                    <th scope="col" className="px-4 py-3 font-medium">{copy.columns.reference}</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((r) => (
                    <tr key={r.id} className="border-t border-border align-top">
                      <td className="px-4 py-3">
                        {/* A plain link: Next.js 15.5 can stall its Link on this list, leaving the office on it after the press (#252; the admission journey met it on 9 December 2026). */}
                        <a
                          href={`/${school}/admissions/${r.id}`}
                          className="text-text font-medium underline underline-offset-4 decoration-muted/50 hover:decoration-text"
                        >
                          {childName(r)}
                        </a>
                        <span className="mt-1 flex flex-wrap gap-1.5">
                          {duplicates.has(r.id) ? (
                            <span title={copy.duplicateHint} className="rounded border border-primary/60 px-1.5 py-0.5 text-[15px] text-primary-hover">
                              {copy.duplicate}
                            </span>
                          ) : null}
                          {r.age_outside_rule ? (
                            <span className="rounded border border-edge px-1.5 py-0.5 text-[15px] text-muted">{copy.ageOutside}</span>
                          ) : null}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-text">
                        {className.get(r.class_level_id) ?? "—"}
                        <span className="block text-[15px] text-muted">{sessionName.get(r.session_id) ?? ""}</span>
                      </td>
                      <td className="px-4 py-3 text-text tabular-nums whitespace-nowrap">{receivedAt(r.submitted_at)}</td>
                      <td className="px-4 py-3">
                        <span className={r.status === "submitted" ? "text-text font-medium" : "text-text"}>{copy.statuses[r.status]}</span>
                      </td>
                      <td className="px-4 py-3 text-text">
                        {r.contact ? (
                          <>
                            {r.contact.name}
                            {r.contact.phone ? <span className="block text-[15px] text-muted tabular-nums">{r.contact.phone}</span> : null}
                          </>
                        ) : (
                          copy.noContact
                        )}
                      </td>
                      <td className="px-4 py-3 text-text">{copy.documents(r.documents)}</td>
                      <td className="px-4 py-3 tabular-nums font-medium tracking-[0.02em] text-[15px] text-text whitespace-nowrap">{r.reference}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}
