import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { drawWhen, slipReference } from "@/lib/admissions/entry-draws";
import { LIST_GROUPS, orderEntries, seatPlan, standingOf, twinsOf, type ListGroup } from "@/lib/admissions/entry-lists";
import { listEntries, pointsByCriterion, type PublicChild, type PublicClass, type PublicLists, type PublicScheme } from "@/lib/admissions/entry-public";
import { formatDate } from "@/lib/dates";
import { PAGE_GUTTER } from "@/lib/page-frame";
import { SLUG_PATTERN } from "@/lib/school/reserved-slugs";
import { settingsFromRows } from "@/lib/settings/registry";
import { createAdminClient } from "@/lib/supabase/admin";
import { DEFAULT_TERMS, termsFor } from "@/lib/terms";
import PrintButton from "@/app/[school]/admissions/poster/PrintButton";
import ClassLists, { type PublicRow, type PublicSection } from "./ClassLists";
import DrawCheck from "./DrawCheck";
import { publicListsCopy, type PublicListsCopy } from "./copy";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Admission lists — Rahat",
  robots: { index: false, follow: false },
};

/**
 * A school's public admission lists (docs/admissions.md, step 17), at
 * app.userahat.com/apply/<school>/lists, reached from the QR page once forms
 * close. No sign-in. For each published entry-level scheme: the draws of lots
 * not held yet, then, one entry Class at a time (?class=), what is up today
 * in India: the children who applied, every applicant's points, or the first
 * list group by group, each from the day the school set (the owner, 8 October
 * 2026; Delhi's circular of 22 November 2025, paragraphs 2, 12 and 16).
 *
 * The page reads only what entry_public_lists gives, through the service
 * role, which may run that one function and touch no table; the function
 * decides what is up on which day. Made for phones first, like the form, and
 * printable for the notice board.
 */
export default async function PublicListsPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ session?: string | string[]; class?: string | string[] }>;
}) {
  const { school } = await params;
  const asked = await searchParams;
  if (!SLUG_PATTERN.test(school) || school.length > 63) notFound();

  let page: PublicLists | null;
  try {
    const { data, error } = await createAdminClient().rpc("entry_public_lists", { p_slug: school });
    if (error) throw error;
    page = data as unknown as PublicLists | null;
  } catch (err) {
    console.error("[apply/lists] Couldn't read the school's lists:", err);
    const words = publicListsCopy(DEFAULT_TERMS).unavailable;
    return <Message title={words.title} body={words.body} />;
  }
  if (!page) notFound();

  const terms = termsFor(settingsFromRows(page.settings as never));
  const copy = publicListsCopy(terms);
  const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);
  const scheme = page.schemes.find((s) => s.session === one(asked.session)) ?? page.schemes[0] ?? null;
  const klass = scheme ? (scheme.classes.find((c) => c.id === one(asked.class)) ?? scheme.classes[0] ?? null) : null;
  const href = (session: string, classId?: string) => {
    const q = new URLSearchParams({ session });
    if (classId) q.set("class", classId);
    return `/apply/${page.school.slug}/lists?${q}`;
  };
  const pill = (active: boolean) =>
    `inline-flex min-h-[44px] items-center rounded-md border px-3 text-[15px] ${active ? "border-text bg-text text-bg" : "border-edge text-text hover:border-text"}`;

  return (
    <main className={`min-h-[100dvh] py-10 sm:py-14 ${PAGE_GUTTER}`}>
      <style>{PRINT_STYLE}</style>
      {/* Edge to edge, like Rahat's pages on a wide screen: the width goes to the tables' columns. */}
      <div className="flex w-full flex-col">
        <p className="text-[15px] font-medium uppercase tracking-[0.08em] text-muted">{page.school.name}</p>
        <h1 className="mt-2 font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{copy.title}</h1>
        <p className="no-print mt-3 max-w-[64ch] text-[18px] leading-[1.55] text-muted">{copy.intro}</p>
        <Link href={`/apply/${page.school.slug}`} className="no-print mt-3 self-start text-[15px] text-muted underline underline-offset-4 decoration-muted/40 hover:text-text">
          {copy.back}
        </Link>
        <a href={`/apply/${page.school.slug}/status`} className="no-print mt-1 self-start text-[15px] text-muted underline underline-offset-4 decoration-muted/40 hover:text-text">
          {copy.checkApplication}
        </a>

        {!scheme ? (
          <p className="mt-8 text-[18px] text-text">{copy.nothing}</p>
        ) : (
          <>
            {page.schemes.length > 1 ? (
              <nav className="no-print mt-8 flex flex-wrap gap-2" aria-label={copy.sessionNav}>
                {page.schemes.map((s) => (
                  <Link key={s.session} href={href(s.session)} aria-current={s === scheme ? "page" : undefined} className={pill(s === scheme)}>
                    {copy.session(s.session)}
                  </Link>
                ))}
              </nav>
            ) : null}
            <h2 className="mt-8 font-heading font-semibold text-text text-[26px] leading-[1.2]">{copy.session(scheme.session)}</h2>

            {scheme.draws.length > 0 ? <Draws scheme={scheme} copy={copy} /> : null}
            {(scheme.held ?? []).length > 0 ? <HeldDraws scheme={scheme} copy={copy} terms={terms} /> : null}

            <nav className="no-print mt-6 flex flex-wrap items-center gap-2" aria-label={copy.klass}>
              <span className="mr-2 text-[15px] text-muted">{copy.klass}</span>
              {scheme.classes.map((c) => (
                <Link key={c.id} href={href(scheme.session, c.id)} aria-current={c === klass ? "page" : undefined} className={pill(c === klass)}>
                  {c.name}
                </Link>
              ))}
            </nav>
            {klass ? <ClassPart scheme={scheme} klass={klass} copy={copy} terms={terms} /> : null}
          </>
        )}
      </div>
    </main>
  );
}

/** The draws of lots not held yet: Delhi's notice on the website (paragraph 16), no names. */
function Draws({ scheme, copy }: { scheme: PublicScheme; copy: PublicListsCopy }) {
  return (
    <section className="no-print mt-6 flex max-w-[64rem] flex-col gap-3 rounded-md border border-border bg-surface p-5" aria-labelledby="draws-heading">
      <h3 id="draws-heading" className="font-heading font-semibold text-text text-[22px] leading-[1.3]">
        {copy.draws.heading}
      </h3>
      <p className="max-w-[64ch] text-[15px] leading-[1.5] text-muted">{copy.draws.intro}</p>
      <ul className="flex flex-col gap-2 text-[18px] leading-[1.5] text-text">
        {scheme.draws.map((d) => (
          <li key={`${d.class}:${d.seat_group}:${d.kind}:${d.points ?? ""}`}>
            {copy.draws.line(d.class, copy.draws.block(d.kind, d.seat_group, d.points), drawWhen(d.held_at), d.place, d.method === "on_screen")}
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * The draws held on screen (step 20): each with its number and the order it
 * gave, every result newest first, and a check that repeats the order in the
 * visitor's browser.
 */
function HeldDraws({ scheme, copy, terms }: { scheme: PublicScheme; copy: PublicListsCopy; terms: ReturnType<typeof termsFor> }) {
  const words = copy.held;
  return (
    <section className="mt-6 flex max-w-[64rem] flex-col gap-4 rounded-md border border-border bg-surface p-5" aria-labelledby="held-heading">
      <h3 id="held-heading" className="font-heading font-semibold text-text text-[22px] leading-[1.3]">
        {words.heading}
      </h3>
      <p className="max-w-[64ch] text-[15px] leading-[1.5] text-muted">{words.intro}</p>
      {(scheme.held ?? []).map((d) => (
        <article key={`${d.class}:${d.seat_group}:${d.kind}:${d.points ?? ""}`} className="flex flex-col gap-3 border-t border-border pt-4">
          <h4 className="text-[18px] font-semibold text-text">{words.title(d.class, copy.draws.block(d.kind, d.seat_group, d.points))}</h4>
          {d.results.map((r, i) => {
            const slips = r.order.map((o) => ({ position: o.position, reference: slipReference(o.children.map((c) => c.reference)), names: o.children.map((c) => [c.first_name, c.last_name].filter(Boolean).join(" ")).sort((x, y) => x.localeCompare(y, "en-IN")) }));
            return (
              <div key={`${r.held_at}:${r.seed}`} className="flex flex-col gap-2">
                <p className="text-[18px] text-text">
                  {words.drawn(drawWhen(r.held_at), r.seed)} {i === 0 ? words.counts : words.replaced}
                </p>
                {r.reason ? <p className="text-[15px] text-muted">{words.again(r.reason)}</p> : null}
                <ol className="flex flex-col gap-1">
                  {slips.map((s) => (
                    <li key={s.reference} className="flex gap-3 text-[18px] text-text">
                      <span className="w-8 shrink-0 text-right tabular-nums text-muted">{s.position}.</span>
                      <span>
                        {s.names.join(" and ")} <span className="text-[15px] tabular-nums text-muted">{s.reference}</span>
                      </span>
                    </li>
                  ))}
                </ol>
                <DrawCheck number={r.seed} references={slips.map((s) => s.reference)} terms={terms} />
              </div>
            );
          })}
        </article>
      ))}
    </section>
  );
}

/** One entry Class: what is up today, or when the first thing goes up. */
function ClassPart({ scheme, klass, copy, terms }: { scheme: PublicScheme; klass: PublicClass; copy: PublicListsCopy; terms: ReturnType<typeof termsFor> }) {
  const columns = scheme.criteria.map((k) => copy.columns[k] ?? k);
  const queries = scheme.queries_from ? copy.stage.queries(formatDate(scheme.queries_from), scheme.queries_until ? formatDate(scheme.queries_until) : null) : null;
  const ahead = [
    scheme.applicants_on && klass.stage === "none" ? copy.stage.next.applicants(formatDate(scheme.applicants_on)) : null,
    scheme.points_on && (klass.stage === "none" || klass.stage === "applicants") ? copy.stage.next.points(formatDate(scheme.points_on)) : null,
    scheme.first_list_on && klass.stage !== "list" && !klass.list_due ? copy.stage.next.list(formatDate(scheme.first_list_on)) : null,
  ].filter((s): s is string => s !== null);

  let heading: string | null = null;
  let lines: string[] = [];
  let sections: PublicSection[] = [];
  if (klass.stage === "list") {
    heading = copy.stage.list.heading;
    // The next list still to go up, when the scheme has one (step 21b).
    const upcoming = (
      [
        ["second", scheme.second_list_on],
        ["later", scheme.later_list_on],
      ] as const
    ).find(([r, on]) => on && !klass.later.some((l) => l.round === r));
    lines = [
      copy.stage.list.put(formatDate(scheme.first_list_on)),
      ...(queries && klass.later.length === 0 ? [queries] : []),
      ...(upcoming ? [copy.stage.next.later(upcoming[0], formatDate(upcoming[1]))] : []),
    ];
    sections = firstList(scheme, klass, copy);
  } else if (klass.stage === "points" || klass.stage === "applicants") {
    const points = klass.stage === "points";
    heading = points ? copy.stage.points.heading : copy.stage.applicants.heading;
    lines = [
      ...(klass.list_due ? [copy.stage.due] : []),
      points ? copy.stage.points.put(formatDate(scheme.points_on), klass.children.length) : copy.stage.applicants.put(formatDate(scheme.applicants_on), klass.children.length),
      ...(points ? [copy.stage.points.note] : []),
      ...ahead,
    ];
    sections = [
      {
        key: "all",
        heading: null,
        lines: [],
        rows: klass.children.map(
          (c): PublicRow => ({
            key: c.reference,
            place: null,
            firstName: c.first_name,
            lastName: c.last_name,
            reference: c.reference,
            notes: [],
            applied: copy.appliedFor(c.applied_group),
            cells: points
              ? pointsByCriterion(scheme.criteria, c.breakdown).map((p) => (p.checking ? copy.table.checking : p.points === null ? copy.table.noClaim : String(p.points)))
              : [],
            total: points ? String(c.points ?? 0) : null,
          }),
        ),
      },
    ];
  }

  return (
    <>
      {/* The newest list first: the second and later lists that are up (step 21b). */}
      {/* Printing gives the Class's lists together, so one button, on the newest. */}
      {[...klass.later].reverse().map((l, i) => (
        <section key={l.round} className="mt-6 flex flex-col gap-4" aria-labelledby={`list-${l.round}-heading`}>
          <h3 id={`list-${l.round}-heading`} className="font-heading font-semibold text-text text-[26px] leading-[1.2]">
            {`${klass.name}: ${copy.stage.later.heading(l.round)}`}
          </h3>
          <p className="max-w-[64ch] text-[15px] leading-[1.5] text-muted">{copy.stage.later.put(formatDate(l.on))}</p>
          {i === 0 ? (
            <div className="no-print flex flex-col items-start gap-1">
              <PrintButton>{copy.printAll}</PrintButton>
              <p className="text-[15px] text-muted">{copy.printNote}</p>
            </div>
          ) : null}
          <ClassLists sections={laterList(scheme, klass, l.children, copy)} columns={columns} terms={terms} />
        </section>
      ))}
      <section className="mt-6 flex flex-col gap-4" aria-labelledby="class-heading">
        <h3 id="class-heading" className="font-heading font-semibold text-text text-[26px] leading-[1.2]">
          {heading ? `${klass.name}: ${heading}` : klass.name}
        </h3>
        {heading === null ? (
          <div className="flex flex-col gap-1">
            <p className="text-[18px] text-text">{klass.list_due ? copy.stage.due : copy.stage.none(klass.name)}</p>
            {ahead.map((a) => (
              <p key={a} className="text-[15px] text-muted">
                {a}
              </p>
            ))}
          </div>
        ) : (
          <>
            {lines.map((l) => (
              <p key={l} className="max-w-[64ch] text-[15px] leading-[1.5] text-muted">
                {l}
              </p>
            ))}
            {klass.later.length === 0 ? (
              <div className="no-print flex flex-col items-start gap-1">
                <PrintButton>{copy.print}</PrintButton>
                <p className="text-[15px] text-muted">{copy.printNote}</p>
              </div>
            ) : null}
            <ClassLists sections={sections} columns={columns} terms={terms} />
          </>
        )}
      </section>
    </>
  );
}

/** The first list, group by group as the Lists page shows it: the seats, then each child's place and points. */
function firstList(scheme: PublicScheme, klass: PublicClass, copy: PublicListsCopy): PublicSection[] {
  const entries = listEntries(klass.children);
  const plan = seatPlan(
    { seats: klass.seats, generalFill: klass.general_fill, groups: klass.groups as Parameters<typeof seatPlan>[0]["groups"] },
    (g) => entries.filter((e) => e.seatGroup === g).length,
  );
  const management = plan.management > 0 ? ` ${copy.plan.management(plan.management)}` : "";
  const sections: PublicSection[] = [
    { key: "plan", heading: null, lines: [`${copy.plan.declared(klass.name, plan.declared, plan.directorate)}${management}`], rows: [] },
  ];
  for (const g of plan.groups) {
    const inGroup = orderEntries(entries.filter((e) => e.seatGroup === g.kind));
    sections.push({
      key: g.kind,
      heading: copy.groups[g.kind as ListGroup],
      lines: [`${copy.plan.group(g.seats, g.fill, g.passed)} ${copy.plan.count(inGroup.length)}.`],
      rows: inGroup.map(
        (e): PublicRow => {
          const c = klass.children.find((x) => x.reference === e.reference)!;
          const twins = twinsOf(e, entries);
          return {
            key: e.reference,
            place: copy.table.standing(standingOf(e, g, inGroup)),
            firstName: c.first_name,
            lastName: c.last_name,
            reference: e.reference,
            notes: [
              ...(twins.length > 0 ? [copy.table.twin(twins)] : []),
              ...(e.appliedGroup !== e.seatGroup ? [copy.table.moved(e.appliedGroup)] : []),
            ],
            applied: null,
            cells: pointsByCriterion(scheme.criteria, c.breakdown).map((p) => (p.points === null ? copy.table.noClaim : String(p.points))),
            total: String(e.points),
          };
        },
      ),
    });
  }
  // The set-aside groups in the scheme's order, then the general seats (seatPlan).
  return sections;
}

/**
 * A second or later list, group by group (step 21b): only its children, the
 * newly offered first, then the waiting list in order. Its seats are what
 * the earlier lists left, so no seat line, only how many children.
 */
function laterList(scheme: PublicScheme, klass: PublicClass, children: PublicChild[], copy: PublicListsCopy): PublicSection[] {
  const entries = listEntries(children);
  return LIST_GROUPS.flatMap((g): PublicSection[] => {
    const inGroup = orderEntries(entries.filter((e) => e.seatGroup === g));
    if (inGroup.length === 0) return [];
    const seats = { fill: (klass.groups.find((x) => x.kind === g)?.fill ?? klass.general_fill) as "points" | "lottery", seats: inGroup.filter((e) => e.outcome === "offered").length };
    return [
      {
        key: g,
        heading: copy.groups[g],
        lines: [`${copy.plan.count(inGroup.length)}.`],
        rows: inGroup.map((e): PublicRow => {
          const c = children.find((x) => x.reference === e.reference)!;
          const twins = twinsOf(e, entries);
          return {
            key: e.reference,
            place: copy.table.standing(standingOf(e, seats, inGroup)),
            firstName: c.first_name,
            lastName: c.last_name,
            reference: e.reference,
            notes: [
              ...(twins.length > 0 ? [copy.table.twin(twins)] : []),
              ...(e.appliedGroup !== e.seatGroup ? [copy.table.moved(e.appliedGroup)] : []),
            ],
            applied: null,
            cells: pointsByCriterion(scheme.criteria, c.breakdown).map((p) => (p.points === null ? copy.table.noClaim : String(p.points))),
            total: String(e.points),
          };
        }),
      },
    ];
  });
}

function Message({ title, body }: { title: string; body: string }) {
  return (
    <main className="min-h-[100dvh] px-4 py-16 sm:px-6">
      <div className="mx-auto w-full max-w-[640px] flex flex-col gap-3">
        <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.2] tracking-tight">{title}</h1>
        <p className="text-[18px] leading-[1.55] text-muted">{body}</p>
      </div>
    </main>
  );
}

// The search hides rows on screen only; printed, the list is whole, black on white, without the page's controls.
const PRINT_STYLE = `
.search-hidden { display: none; }
@media print {
  @page { size: A4 portrait; margin: 12mm; }
  html, body { background: #ffffff !important; color: #1d1214 !important; }
  .no-print { display: none !important; }
  .search-hidden { display: revert !important; }
  table { font-size: 11pt; }
  th, td { display: table-cell !important; }
  td span.md\\:hidden { display: none !important; }
}
`;
