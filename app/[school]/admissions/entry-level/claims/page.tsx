import Link from "next/link";
import { notFound } from "next/navigation";
import RefusalView from "@/components/app/RefusalView";
import RememberChoice from "@/components/app/RememberChoice";
import { DOCUMENTS_BUCKET } from "@/lib/admissions/documents";
import { CLAIM_FILTERS, filterStatus, PAGE_SIZE, type ClaimFilter } from "@/lib/admissions/entry-claim-checks";
import { readClaimsPage, readEntryScheme } from "@/lib/admissions/entry-scheme";
import { screensAdapt } from "@/lib/habits/adapts";
import { CONTROLS, oneOf, readChoice } from "@/lib/habits/choices";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { can } from "@/lib/permissions/check";
import { isAdminRole } from "@/lib/roles";
import { refusalWords } from "@/lib/school/refusal";
import { isUuid } from "@/lib/school/sessions";
import { signedInAs } from "@/lib/school/signed-in-as";
import { staffForPage } from "@/lib/school/staff-actor";
import { readSchoolSettings } from "@/lib/settings/read";
import { createAdminClient } from "@/lib/supabase/admin";
import { readData } from "@/lib/supabase/read-guard";
import { termsFor } from "@/lib/terms";
import ClaimsBoard, { type Band } from "./ClaimsBoard";
import { claimsCopy } from "./copy";

export const metadata = { title: "Checking claims — Rahat" };

/** How long a proof's link works: long enough to look through a page of claims, short enough not to travel. */
const LINK_SECONDS = 600;

/**
 * Checking claims (docs/admissions.md, step 15): the claims on a published
 * scheme's entry-level applications, one Class at a time, for the office to
 * accept or refuse before the lists. "Check against Rahat's records" settles
 * what Rahat's own records can; each other claim shows the family's answers,
 * Rahat's finding and the proof beside it, with Accept and Refuse (a typed
 * locality is placed in a band). To check first, then refused and accepted,
 * twenty at a time.
 *
 * For whoever holds "admit children", who decides, and the school's admin,
 * who sees; everyone else on staff is told who the page is for (#228). The
 * session (?session=, the next one by default, as on the scheme's page), the
 * Class (?class=), the filter (?show=) and the page (?page=) live in the
 * address. Everything is read through the person's own client; only then does
 * the server make ten-minute links to the proofs.
 *
 * With no Class in the address it opens on the Class the person chose last,
 * if the scheme still has it, else the first (habits' remembered choices,
 * lib/habits/choices.ts); choosing another Class is remembered in its place.
 */
export default async function ClaimsPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ session?: string | string[]; class?: string | string[]; show?: string | string[]; page?: string | string[] }>;
}) {
  const { school } = await params;
  const asked = await searchParams;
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
  // The Class chosen last is kept and used, but never the admin's, whose screens Rahat does not arrange (audit
  // F-254, lib/habits/adapts.ts).
  const adapts = screensAdapt(actor.role);
  const [settings, schoolRow, sessionRows, classRows, remembered] = await Promise.all([
    readSchoolSettings(supabase, schoolId),
    supabase.from("schools").select("current_session_id").eq("id", schoolId).maybeSingle(),
    supabase.from("academic_sessions").select("id, name, starts_on").eq("school_id", schoolId).is("archived_at", null).order("starts_on"),
    supabase.from("class_levels").select("id, name").eq("school_id", schoolId).order("sort_order").order("name"),
    adapts ? readChoice(supabase, schoolId, CONTROLS.claimsClass) : null,
  ]);
  const terms = termsFor(settings);
  const copy = claimsCopy(terms);
  const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

  const currentId = readData(schoolRow)?.current_session_id ?? null;
  const all = readData(sessionRows) ?? [];
  const current = all.find((s) => s.id === currentId) ?? null;
  const offered = all.filter((s) => !current || s.starts_on >= current.starts_on);
  const next = current ? offered.find((s) => s.starts_on > current.starts_on) : undefined;
  const chosen = offered.find((s) => s.id === one(asked.session)) ?? next ?? current ?? offered[0] ?? null;
  const scheme = chosen ? await readEntryScheme(supabase, schoolId, chosen.id) : null;
  const published = scheme?.status === "published" ? scheme : null;

  const names = new Map((readData(classRows) ?? []).map((c) => [c.id, c.name]));
  const classes = (published?.classes ?? []).map((c) => ({ id: c.classLevelId, name: names.get(c.classLevelId) ?? "" }));
  const askedClass = one(asked.class);
  const chosenClass = classes.find((c) => askedClass && isUuid(askedClass) && c.id === askedClass) ?? null;
  const lastClass = oneOf(
    remembered,
    classes.map((c) => c.id),
  );
  const klass = chosenClass ?? classes.find((c) => c.id === lastClass) ?? classes[0] ?? null;
  const filter: ClaimFilter = (CLAIM_FILTERS as readonly string[]).includes(one(asked.show) ?? "") ? (one(asked.show) as ClaimFilter) : "to_check";
  const page = Math.max(0, Math.floor(Number(one(asked.page) ?? 0)) || 0);

  const href = (over: { session?: string; class?: string; show?: ClaimFilter; page?: number }) => {
    const q = new URLSearchParams();
    if (chosen) q.set("session", over.session ?? chosen.id);
    if (klass && !over.session) q.set("class", over.class ?? klass.id);
    q.set("show", over.show ?? filter);
    if ((over.page ?? 0) > 0) q.set("page", String(over.page));
    return `/${school}/admissions/entry-level/claims?${q}`;
  };

  let board: React.ReactNode = null;
  if (published && klass) {
    const [result, bandRows] = await Promise.all([
      readClaimsPage(supabase, published.id, klass.id, filterStatus[filter], page),
      supabase
        .from("entry_criterion_options")
        .select("id, label, points, sort_order, entry_criteria!inner(kind)")
        .eq("scheme_id", published.id)
        .eq("entry_criteria.kind", "distance")
        .order("sort_order"),
    ]);
    const bands: Band[] = (readData(bandRows) ?? []).map((b) => ({ id: b.id, label: b.label, points: b.points }));
    // Links to the proofs, made only now that the person's own read has found them.
    const paths = result.claims.flatMap((c) => c.documents.map((d) => d.path));
    const links: Record<string, string> = {};
    let linksFailed = false;
    if (paths.length > 0) {
      try {
        const { data } = await createAdminClient().storage.from(DOCUMENTS_BUCKET).createSignedUrls(paths, LINK_SECONDS);
        for (const l of data ?? []) if (l.path && l.signedUrl) links[l.path] = l.signedUrl;
      } catch (err) {
        console.error("[claims] Couldn't make proof links:", err);
      }
      linksFailed = Object.keys(links).length < paths.length;
    }
    const total = result.total;
    board = (
      <>
        <p className="mt-6 flex flex-wrap gap-x-5 gap-y-1 text-[18px] text-text tabular-nums">
          <span className="font-medium">{copy.counts.unchecked(result.counts.unchecked)}</span>
          <span>{copy.counts.accepted(result.counts.accepted)}</span>
          <span>{copy.counts.refused(result.counts.refused)}</span>
        </p>
        <ClaimsBoard
          school={school}
          schemeId={published.id}
          decides={can(actor, "pupils.admit")}
          terms={terms}
          claims={result.claims}
          links={links}
          linksFailed={linksFailed}
          bands={bands}
          filter={filter}
          filters={CLAIM_FILTERS.map((f) => ({
            key: f,
            href: href({ show: f }),
            count: result.counts[filterStatus[f]],
          }))}
        />
        {total > PAGE_SIZE ? (
          <nav className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 text-[15px]" aria-label={copy.range(page * PAGE_SIZE + 1, Math.min(total, (page + 1) * PAGE_SIZE), total)}>
            {page > 0 ? (
              <Link href={href({ page: page - 1 })} className="underline underline-offset-4 decoration-muted/60 hover:decoration-text">
                {copy.earlier}
              </Link>
            ) : null}
            <span className="text-muted tabular-nums">{copy.range(page * PAGE_SIZE + 1, Math.min(total, (page + 1) * PAGE_SIZE), total)}</span>
            {(page + 1) * PAGE_SIZE < total ? (
              <Link href={href({ page: page + 1 })} className="underline underline-offset-4 decoration-muted/60 hover:decoration-text">
                {copy.later}
              </Link>
            ) : null}
          </nav>
        ) : null}
      </>
    );
  }

  const pill = (active: boolean) =>
    `inline-flex items-center rounded-md border px-3 py-1.5 text-[15px] ${active ? "border-text bg-text text-bg" : "border-border text-text hover:border-muted"}`;

  return (
    <section className={`${PAGE_GUTTER} py-12 md:py-16`}>
      {chosenClass && adapts ? (
        <RememberChoice schoolId={schoolId} control={CONTROLS.claimsClass} value={chosenClass.id} remembered={remembered} />
      ) : null}
      <Link
        href={`/${school}/admissions/entry-level${chosen ? `?session=${chosen.id}` : ""}`}
        className="text-[15px] text-muted hover:text-text underline underline-offset-4 decoration-muted/40"
      >
        {copy.back}
      </Link>
      <h1 className="mt-4 font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{copy.title}</h1>
      <p className={`mt-3 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{copy.intro}</p>
      {published && chosen ? (
        <p className="mt-3 text-[18px]">
          <Link
            href={`/${school}/admissions/entry-level/lists?session=${chosen.id}${klass ? `&class=${klass.id}` : ""}`}
            className="text-text underline underline-offset-4 decoration-muted/60 hover:decoration-text"
          >
            {copy.lists}
          </Link>
        </p>
      ) : null}
      {!chosen ? (
        <p className={`mt-8 text-text text-[18px] ${PROSE}`}>{copy.noSessions}</p>
      ) : (
        <>
          {offered.length > 1 ? (
            <nav className="mt-8 flex flex-wrap items-center gap-2" aria-label={copy.session}>
              <span className="mr-2 text-[15px] text-muted">{copy.session}</span>
              {offered.map((s) => (
                <Link key={s.id} href={href({ session: s.id })} aria-current={s.id === chosen.id ? "page" : undefined} className={pill(s.id === chosen.id)}>
                  {s.name}
                </Link>
              ))}
            </nav>
          ) : null}
          {!published ? (
            <p className={`mt-8 text-text text-[18px] ${PROSE}`}>{copy.noScheme}</p>
          ) : (
            <>
              <nav className="mt-4 flex flex-wrap items-center gap-2" aria-label={copy.klass}>
                <span className="mr-2 text-[15px] text-muted">{copy.klass}</span>
                {classes.map((c) => (
                  <Link key={c.id} href={href({ class: c.id, page: 0 })} aria-current={c.id === klass?.id ? "page" : undefined} className={pill(c.id === klass?.id)}>
                    {c.name}
                  </Link>
                ))}
              </nav>
              {board}
            </>
          )}
        </>
      )}
    </section>
  );
}
