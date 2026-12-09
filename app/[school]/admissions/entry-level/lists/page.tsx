import Link from "next/link";
import { notFound } from "next/navigation";
import RefusalView from "@/components/app/RefusalView";
import { readListPage } from "@/lib/admissions/entry-list-read";
import { drawsNeeded, likelyTwins, orderEntries, ROUNDS, seatPlan, standingOf, twinsOf, type ListEntry, type ListGroup, type Round } from "@/lib/admissions/entry-lists";
import { readCriterionKinds, readEntryScheme } from "@/lib/admissions/entry-scheme";
import { receivedAt } from "@/lib/admissions/applications";
import { formatDate, istToday } from "@/lib/dates";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { can } from "@/lib/permissions/check";
import { isAdminRole } from "@/lib/roles";
import { refusalWords } from "@/lib/school/refusal";
import { isUuid } from "@/lib/school/sessions";
import { signedInAs } from "@/lib/school/signed-in-as";
import { staffForPage } from "@/lib/school/staff-actor";
import { readSchoolSettings } from "@/lib/settings/read";
import { readData } from "@/lib/supabase/read-guard";
import { termsFor } from "@/lib/terms";
import { listsCopy, type ListsCopy } from "./copy";
import ListActions from "./ListActions";
import ListNotice from "./ListNotice";
import OpenOffers from "./OpenOffers";
import TwinsPanel from "./TwinsPanel";

export const metadata = { title: "Lists — Rahat" };

/**
 * The entry-level lists (docs/admissions.md, steps 16 and 21b): for each entry
 * Class of a published scheme, its first list and waiting list, group by
 * group, with every child's points criterion by criterion (Delhi's circular
 * of 22 November 2025, paragraph 12). Whoever admits children builds the list
 * (once every claim is checked), confirms twins Rahat suggests, and publishes
 * it once forms have closed and every draw it needs is held; the admin sees.
 * Then, on the days the scheme sets, the second list and the later one offer
 * the seats children did not keep to the children still waiting, once every
 * earlier offer is settled (the owner, 8 October 2026). Everyone else on
 * staff is told who the page is for (#228).
 *
 * The session (?session=, the next one by default, as on the scheme's page),
 * the Class (?class=) and the list (?round=, the latest built by default)
 * live in the address. Everything is read through the person's own client.
 */
export default async function ListsPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ session?: string | string[]; class?: string | string[]; round?: string | string[] }>;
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
  const [settings, schoolRow, sessionRows, classRows] = await Promise.all([
    readSchoolSettings(supabase, schoolId),
    supabase.from("schools").select("current_session_id").eq("id", schoolId).maybeSingle(),
    supabase.from("academic_sessions").select("id, name, starts_on").eq("school_id", schoolId).is("archived_at", null).order("starts_on"),
    supabase.from("class_levels").select("id, name").eq("school_id", schoolId).order("sort_order").order("name"),
  ]);
  const terms = termsFor(settings);
  const copy = listsCopy(terms);
  const decides = can(actor, "pupils.admit");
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
  const classes = (published?.classes ?? []).map((c) => ({ ...c, name: names.get(c.classLevelId) ?? "" }));
  const askedClass = one(asked.class);
  const klass = classes.find((c) => askedClass && isUuid(askedClass) && c.classLevelId === askedClass) ?? classes[0] ?? null;

  const askedRound = one(asked.round);
  const href = (over: { session?: string; class?: string; round?: Round }) => {
    const q = new URLSearchParams();
    if (chosen) q.set("session", over.session ?? chosen.id);
    if (klass && !over.session) q.set("class", over.class ?? klass.classLevelId);
    if (over.round) q.set("round", over.round);
    return `/${school}/admissions/entry-level/lists?${q}`;
  };

  const pill = (active: boolean) =>
    `inline-flex min-h-[44px] items-center rounded-md border px-3 text-[15px] ${active ? "border-text bg-text text-bg" : "border-edge text-text hover:border-text"}`;

  let body: React.ReactNode = null;
  if (published && klass) {
    const t = istToday();
    const today = `${t.year}-${String(t.month).padStart(2, "0")}-${String(t.day).padStart(2, "0")}`;
    const [page, kinds] = await Promise.all([
      readListPage(supabase, published.id, klass.classLevelId, {
        round: ROUNDS.find((r) => r === askedRound),
        steps: published.steps,
        today,
      }),
      readCriterionKinds(supabase),
    ]);
    const columns = published.criteria.map((c) => ({ kind: c.kind, label: copy.columns[c.kind] ?? kinds.find((k) => k.code === c.kind)?.label ?? c.kind }));
    const childrenIn = (g: ListGroup) => page.entries.filter((e) => e.seatGroup === g).length;
    // The list to build next (step 21b): a later one fills only the seats children did not keep.
    const isNext = page.round === page.next;
    const later = page.round !== "first";
    const plan = seatPlan(klass, childrenIn, isNext && later ? (g) => page.held[g] : undefined);
    const step = (code: string) => published.steps.find((s) => s.step === code)?.startsOn ?? null;
    const formsClose = step("forms_close");
    const closing = step("closing");
    const listOn = page.rounds.find((r) => r.round === page.round)?.on ?? null;
    const nextOn = page.next ? (page.rounds.find((r) => r.round === page.next)?.on ?? null) : null;
    const draws = drawsNeeded(page.entries);
    const openOffers = later && isNext ? page.openOffers : [];
    const publishBlocked = closing && today > closing
      ? copy.state.closed(formatDate(closing))
      : !formsClose || today <= formsClose
        ? copy.state.formsOpen(formatDate(formsClose))
        : draws.draws > 0
          ? copy.state.drawPending(draws.draws, draws.children)
          : openOffers.length > 0
            ? copy.state.offersOpen(openOffers.length)
            : null;
    const isPublished = page.list?.status === "published";
    // A later list is built once the one before it is published.
    const before = ROUNDS[ROUNDS.indexOf(page.round) - 1];
    const waitsForBefore = !isPublished && !isNext && page.next !== null && before !== undefined;
    const suggested = likelyTwins(page.candidates).map((set) => ({
      ids: set.map((a) => a.id),
      names: set.map((a) => a.childName),
      born: formatDate(set[0]!.dateOfBirth),
    }));

    body = (
      <div className="mt-8 flex flex-col gap-10">
        <div className="flex flex-col gap-3">
          {page.rounds.length > 1 ? (
            <nav className="flex flex-wrap items-center gap-2" aria-label={copy.list}>
              <span className="mr-2 text-[15px] text-muted">{copy.list}</span>
              {page.rounds.map((r) => (
                <Link key={r.round} href={href({ round: r.round })} aria-current={r.round === page.round ? "page" : undefined} className={pill(r.round === page.round)}>
                  {copy.rounds[r.round]}
                </Link>
              ))}
            </nav>
          ) : null}
          <p className="text-[18px] text-text">
            {page.applications === 0
              ? copy.state.none
              : waitsForBefore
                ? copy.afterPrevious(before!)
                : !isPublished && page.unchecked > 0
                  ? copy.state.unchecked(page.unchecked)
                  : !page.list
                    ? copy.state.notBuilt
                    : isPublished
                      ? copy.state.published(receivedAt(page.list.publishedAt ?? page.list.builtAt), page.list.publishedBy)
                      : copy.state.built(receivedAt(page.list.builtAt), page.list.builtBy)}
            {!isPublished && !waitsForBefore && page.unchecked > 0 && chosen ? (
              <>
                {" "}
                <Link
                  href={`/${school}/admissions/entry-level/claims?session=${chosen.id}&class=${klass.classLevelId}`}
                  className="underline underline-offset-4 decoration-muted/60 hover:decoration-text"
                >
                  {copy.checkClaims}
                </Link>
              </>
            ) : null}
          </p>
          {listOn ? <p className="text-[15px] text-muted">{copy.listDay(page.round, formatDate(listOn))}</p> : null}
          {isPublished && page.next && nextOn ? (
            <>
              <p className="text-[18px]">
                <Link href={href({ round: page.next })} className="text-text underline underline-offset-4 decoration-muted/60 hover:decoration-text">
                  {copy.nextList}
                </Link>
              </p>
              <p className="text-[15px] text-muted">{copy.nextListDay(page.next, formatDate(nextOn))}</p>
            </>
          ) : isPublished && !page.next && page.round === page.rounds.at(-1)?.round ? (
            <p className="text-[15px] text-muted">{copy.lastList}</p>
          ) : null}
          {page.list && chosen ? (
            <p className="text-[18px]">
              <Link
                href={`/${school}/admissions/entry-level/draws?session=${chosen.id}&class=${klass.classLevelId}`}
                className="text-text underline underline-offset-4 decoration-muted/60 hover:decoration-text"
              >
                {copy.draws}
              </Link>
            </p>
          ) : null}
          {!decides ? (
            <p className="text-[15px] text-muted">{copy.adminNote}</p>
          ) : isNext ? (
            <ListActions
              key={`${klass.classLevelId}:${page.round}`}
              school={school}
              schemeId={published.id}
              classLevelId={klass.classLevelId}
              round={page.round}
              list={page.list ? { id: page.list.id, status: page.list.status, builtAt: page.list.builtAt } : null}
              canBuild={page.applications > 0 && page.unchecked === 0 && !(closing && today > closing)}
              publishBlocked={publishBlocked}
              terms={terms}
            />
          ) : null}
          {isPublished && page.list && listOn ? (
            <ListNotice
              key={`${klass.classLevelId}:${page.round}`}
              school={school}
              listId={page.list.id}
              day={formatDate(listOn)}
              isUp={today >= listOn}
              notice={
                page.list.notice.at
                  ? { state: "sent", sent: page.list.notice.sent, failed: page.list.notice.failed, at: receivedAt(page.list.notice.at) }
                  : page.list.notice.startedAt && Date.now() - new Date(page.list.notice.startedAt).getTime() < 15 * 60_000
                    ? { state: "going" }
                    : { state: "none" }
              }
              decides={decides}
              terms={terms}
            />
          ) : null}
        </div>

        {/* Before a later list, while it is the next: kept with none left, so its last message stays. */}
        {later && isNext ? (
          <OpenOffers
            key={`${klass.classLevelId}:${page.round}`}
            school={school}
            offers={openOffers.map((o) => ({ ...o, until: o.deadline ? formatDate(o.deadline) : null }))}
            decides={decides}
            terms={terms}
          />
        ) : null}

        {/* Twins are confirmed before the first list; afterwards they stay as they are. */}
        {page.round === "first" ? (
          <TwinsPanel key={klass.classLevelId} school={school} suggested={isPublished ? [] : suggested} confirmed={page.twins} decides={decides && !isPublished} terms={terms} />
        ) : null}

        <section className="flex flex-col gap-2" aria-labelledby="seats-heading">
          <h2 id="seats-heading" className="font-heading font-semibold text-text text-[22px] leading-[1.3]">
            {copy.plan.heading}
          </h2>
          <p className={`text-[18px] text-text ${PROSE}`}>
            {copy.plan.declared(klass.name, plan.declared)} {copy.plan.directorate(plan.directorate)}
            {plan.management > 0 ? ` ${copy.plan.management(plan.management)}` : ""}
          </p>
        </section>

        {plan.groups.map((g) => {
          const inGroup = page.entries.filter((e) => e.seatGroup === g.kind);
          return (
            <section key={g.kind} className="flex flex-col gap-3" aria-labelledby={`group-${g.kind}`}>
              <div className="flex flex-col gap-1">
                <h2 id={`group-${g.kind}`} className="font-heading font-semibold text-text text-[22px] leading-[1.3]">
                  {copy.groups[g.kind]}
                </h2>
                {later && !isNext ? (
                  // A published later list: the seats it filled then are not kept, so only its children.
                  <p className="text-[18px] text-text">{copy.groupLater(inGroup.length)}</p>
                ) : (
                  <>
                    <p className="text-[18px] text-text">{copy.groupLine(g.seats, g.fill, g.passed, g.held)}</p>
                    {page.list ? (
                      <p className="text-[15px] text-muted">
                        {inGroup.length > 0
                          ? copy.groupChildren(inGroup.length, g.fill, g.seats, inGroup.every((e) => e.outcome !== "draw"))
                          : later
                            ? copy.noChildrenLater
                            : copy.noChildren}
                      </p>
                    ) : null}
                  </>
                )}
              </div>
              {inGroup.length > 0 ? (
                <ListTable entries={orderEntries(inGroup)} all={page.entries} group={g} columns={columns} copy={copy} />
              ) : null}
            </section>
          );
        })}
      </div>
    );
  }

  return (
    <section className={`${PAGE_GUTTER} py-12 md:py-16`}>
      <Link
        href={`/${school}/admissions/entry-level${chosen ? `?session=${chosen.id}` : ""}`}
        className="text-[15px] text-muted hover:text-text underline underline-offset-4 decoration-muted/40"
      >
        {copy.back}
      </Link>
      <h1 className="mt-4 font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{copy.title}</h1>
      <p className={`mt-3 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{copy.intro}</p>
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
                  <Link
                    key={c.classLevelId}
                    href={href({ class: c.classLevelId })}
                    aria-current={c.classLevelId === klass?.classLevelId ? "page" : undefined}
                    className={pill(c.classLevelId === klass?.classLevelId)}
                  >
                    {c.name}
                  </Link>
                ))}
              </nav>
              {body}
            </>
          )}
        </>
      )}
    </section>
  );
}

/** A group's children, with their place, their points criterion by criterion, and their total. */
function ListTable({
  entries,
  all,
  group,
  columns,
  copy,
}: {
  entries: ListEntry[];
  all: readonly ListEntry[];
  group: { fill: "points" | "lottery"; seats: number };
  columns: { kind: string; label: string }[];
  copy: ListsCopy;
}) {
  const cell = (e: ListEntry, kind: string) => {
    const claim = e.breakdown.find((c) => c.kind === kind);
    if (!claim) return copy.table.noClaim;
    if (claim.status === "refused") return copy.table.refused(claim.points);
    if (claim.status === "unchecked") return copy.table.unchecked;
    return String(claim.points);
  };
  return (
    <div className="overflow-x-auto rounded-xl border border-border">
      {/* The same widths in every group, so the tables line up down the page. */}
      <table className="w-full min-w-[960px] table-fixed border-collapse text-left text-[15px]">
        <colgroup>
          <col className="w-[17rem]" />
          <col className="w-[19rem]" />
          {columns.map((c) => (
            <col key={c.kind} />
          ))}
          <col className="w-[6rem]" />
        </colgroup>
        <thead className="bg-surface text-muted">
          <tr>
            <th scope="col" className="px-4 py-2 font-medium">
              {copy.table.place}
            </th>
            <th scope="col" className="px-4 py-2 font-medium">
              {copy.table.child}
            </th>
            {columns.map((c) => (
              <th key={c.kind} scope="col" className="px-4 py-2 text-right font-medium">
                {c.label}
              </th>
            ))}
            <th scope="col" className="px-4 py-2 text-right font-medium">
              {copy.table.total}
            </th>
          </tr>
        </thead>
        <tbody>
          {entries.map((e) => {
            const twins = twinsOf(e, all);
            return (
              <tr key={e.applicationId} className="border-t border-border align-top">
                <td className="px-4 py-2 text-text">{copy.table.standing(standingOf(e, group, entries))}</td>
                <td className="px-4 py-2">
                  <span className="block text-[18px] font-medium text-text">{e.childName}</span>
                  <span className="block text-muted tabular-nums">{e.reference}</span>
                  {twins.length > 0 ? <span className="block text-muted">{copy.table.twin(twins)}</span> : null}
                  {e.appliedGroup !== e.seatGroup ? <span className="block text-muted">{copy.table.moved(copy.groups[e.appliedGroup])}</span> : null}
                  {e.after ? <span className="block font-medium text-text">{copy.table.after[e.after]}</span> : null}
                </td>
                {columns.map((c) => (
                  <td key={c.kind} className="px-4 py-2 text-right tabular-nums text-text">
                    {cell(e, c.kind)}
                  </td>
                ))}
                <td className="px-4 py-2 text-right text-[18px] font-semibold tabular-nums text-text">{e.points}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
