import Link from "next/link";
import { notFound } from "next/navigation";
import RefusalView from "@/components/app/RefusalView";
import { readDrawsPage } from "@/lib/admissions/entry-draw-read";
import { drawDay, drawDayReached, istParts } from "@/lib/admissions/entry-draws";
import { readListPage } from "@/lib/admissions/entry-list-read";
import { readEntryScheme } from "@/lib/admissions/entry-scheme";
import { istToday } from "@/lib/dates";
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
import { drawsCopy } from "./copy";
import DrawCard from "./DrawCard";
import ScheduleForm from "./ScheduleForm";

export const metadata = { title: "Draws of lots — Rahat" };

/**
 * The draws of lots (docs/admissions.md, step 19): for each entry Class of a
 * published scheme, the draws its list needs (a lottery group with more
 * children than seats, children tied on equal points), held with paper slips
 * in front of the parents and filmed (Delhi's circular of 22 November 2025,
 * paragraph 16). Whoever admits children schedules them at one time and
 * place, and Rahat emails every family in them; prints the slips; and after
 * the draw records the order the slips came out in, which the list then
 * follows. The admin sees. Everyone else on staff is told who the page is
 * for (#228).
 *
 * The session (?session=, the next one by default) and the Class (?class=)
 * live in the address. Everything is read through the person's own client.
 */
export default async function DrawsPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ session?: string | string[]; class?: string | string[] }>;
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
  const copy = drawsCopy(terms);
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

  const href = (over: { session?: string; class?: string }) => {
    const q = new URLSearchParams();
    if (chosen) q.set("session", over.session ?? chosen.id);
    if (klass && !over.session) q.set("class", over.class ?? klass.classLevelId);
    return `/${school}/admissions/entry-level/draws?${q}`;
  };
  const listsHref = `/${school}/admissions/entry-level/lists${chosen ? `?session=${chosen.id}${klass ? `&class=${klass.classLevelId}` : ""}` : ""}`;

  let body: React.ReactNode = null;
  if (published && klass) {
    const t = istToday();
    // The latest list built: the next list's draft once there is one (step 21b).
    const list = await readListPage(supabase, published.id, klass.classLevelId, {
      steps: published.steps,
      today: `${t.year}-${String(t.month).padStart(2, "0")}-${String(t.day).padStart(2, "0")}`,
    });
    const draws = await readDrawsPage(supabase, published.id, klass, list.entries);
    const isPublished = list.list?.status === "published";
    const pending = draws.draws.filter((d) => d.results.length === 0);
    const canSchedule = decides && !isPublished && list.unchecked === 0 && (draws.toSchedule.length > 0 || pending.length > 0);
    const lastPending = pending.at(-1);
    const initial = lastPending
      ? { ...istParts(lastPending.heldAt), place: lastPending.place, method: lastPending.method }
      : { date: "", time: "10:00", place: "", method: "physical" as const };
    const status = isPublished
      ? copy.state.published
      : list.unchecked > 0
        ? copy.state.unchecked(list.unchecked)
        : !list.list
          ? copy.state.notBuilt
          : draws.toSchedule.length === 0 && draws.draws.length === 0
            ? copy.state.none
            : null;

    body = (
      <div className="mt-8 flex flex-col gap-10">
        {status || !decides ? (
          <div className="flex flex-col gap-2">
            {status ? (
              <p className="text-[18px] text-text">
                {status}
                {list.unchecked > 0 && chosen ? (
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
            ) : null}
            {!decides ? <p className="text-[15px] text-muted">{copy.adminNote}</p> : null}
          </div>
        ) : null}

        {canSchedule ? (
          <section className="flex flex-col gap-4" aria-labelledby="schedule-heading">
            <h2 id="schedule-heading" className="font-heading font-semibold text-text text-[26px] leading-[1.2]">
              {draws.toSchedule.length > 0 ? copy.schedule.heading : copy.schedule.headingMove}
            </h2>
            {draws.toSchedule.length > 0 ? (
              <div className="flex flex-col gap-1">
                <p className="text-[18px] text-text">{copy.schedule.needed(draws.toSchedule.length)}</p>
                <ul className="list-disc pl-6 text-[18px] text-text">
                  {draws.toSchedule.map((b) => (
                    <li key={`${b.seatGroup}:${b.kind}:${b.points ?? ""}`}>{copy.block(b)}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            <p className={`text-[15px] text-muted ${PROSE}`}>{draws.toSchedule.length > 0 ? copy.schedule.intro : copy.schedule.introMove}</p>
            <ScheduleForm key={klass.classLevelId} school={school} schemeId={published.id} classLevelId={klass.classLevelId} initial={initial} terms={terms} />
          </section>
        ) : null}

        {draws.draws.length > 0 ? (
          <div className="grid gap-6 xl:grid-cols-2">
            {draws.draws.map((d) => (
              <DrawCard
                key={d.id}
                school={school}
                draw={d}
                slipsHref={`/${school}/admissions/entry-level/draws/slips?draw=${d.id}`}
                screenHref={`/${school}/admissions/entry-level/draws/screen?draw=${d.id}`}
                decides={decides && !isPublished}
                dayReached={drawDayReached(d.heldAt)}
                dayLabel={drawDay(d.heldAt)}
                terms={terms}
              />
            ))}
          </div>
        ) : null}
      </div>
    );
  }

  const pill = (active: boolean) =>
    `inline-flex min-h-[44px] items-center rounded-md border px-3 text-[15px] ${active ? "border-text bg-text text-bg" : "border-edge text-text hover:border-text"}`;

  return (
    <section className={`${PAGE_GUTTER} py-12 md:py-16`}>
      <Link href={listsHref} className="text-[15px] text-muted hover:text-text underline underline-offset-4 decoration-muted/40">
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
