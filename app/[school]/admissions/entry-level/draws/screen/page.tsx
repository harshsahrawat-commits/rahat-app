import Link from "next/link";
import { notFound } from "next/navigation";
import RefusalView from "@/components/app/RefusalView";
import { receivedAt } from "@/lib/admissions/applications";
import { drawDay, drawDayReached, drawWhen, slipReference, type DrawKind } from "@/lib/admissions/entry-draws";
import { readListPage } from "@/lib/admissions/entry-list-read";
import type { ListGroup } from "@/lib/admissions/entry-lists";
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
import { drawsCopy } from "../copy";
import ScreenDraw from "./ScreenDraw";

export const metadata = { title: "Draw on screen — Rahat" };

type Slip = { reference: string; names: string[] };

/**
 * A draw of lots held on screen (docs/admissions.md, step 20; the owner, 8
 * October 2026), for a projector or a screen in the hall where the parents
 * watch: the children in the draw, in order of reference number before
 * anything is drawn; for whoever admits children, from the draw's day, the
 * number the parents make and "Draw…"; then the order drawn, in large type,
 * with its number, which anyone can repeat on the school's admissions page.
 * The admin sees. Everyone else on staff is told who the page is for (#228).
 * The draw (?draw=) is read through the person's own client, so a draw of
 * another school is not found.
 */
export default async function ScreenPage({ params, searchParams }: { params: Promise<{ school: string }>; searchParams: Promise<{ draw?: string | string[] }> }) {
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

  const drawId = typeof asked.draw === "string" && isUuid(asked.draw) ? asked.draw : null;
  if (!drawId) notFound();
  const { supabase, schoolId } = actor;
  const draw = readData(
    await supabase
      .from("entry_draws")
      .select("id, scheme_id, class_level_id, seat_group, kind, points, held_at, place, method, entry_schemes!inner(session_id, academic_sessions!inner(name))")
      .eq("id", drawId)
      .eq("school_id", schoolId)
      .maybeSingle(),
  );
  if (!draw) notFound();
  const session = draw.entry_schemes as unknown as { session_id: string; academic_sessions: { name: string } };
  const [settings, klass, members, results, scheme] = await Promise.all([
    readSchoolSettings(supabase, schoolId),
    supabase.from("class_levels").select("name").eq("id", draw.class_level_id).single(),
    supabase.rpc("entry_draw_members", { p_draw_id: draw.id }),
    supabase.from("entry_draw_results").select("id, held_at, video, present, reason, seed, recorded_at").eq("draw_id", draw.id).order("recorded_at", { ascending: false }),
    readEntryScheme(supabase, schoolId, session.session_id),
  ]);
  const terms = termsFor(settings);
  const copy = drawsCopy(terms);
  const words = copy.screen;
  const resultRows = readData(results) ?? [];
  const memberRows = readData(members) ?? [];
  const [slipRows, apps] = await Promise.all([
    resultRows.length
      ? supabase
          .from("entry_draw_slips")
          .select("result_id, application_id, position")
          .in("result_id", resultRows.map((r) => r.id))
      : Promise.resolve({ data: [], error: null }),
    supabase.from("admission_applications").select("id, reference, first_name, last_name").eq("entry_scheme_id", draw.scheme_id).eq("class_level_id", draw.class_level_id),
  ]);
  const appOf = new Map((readData(apps) ?? []).map((a) => [a.id, a]));
  const slipOf = (appIds: string[]): Slip => {
    const named = appIds.map((id) => appOf.get(id)).filter((a): a is NonNullable<typeof a> => Boolean(a));
    return {
      reference: slipReference(named.map((a) => a.reference)),
      names: named.map((a) => [a.first_name, a.last_name].filter(Boolean).join(" ")).sort((x, y) => x.localeCompare(y, "en-IN")),
    };
  };
  const drawn = resultRows.map((r) => {
    const byPosition = new Map<number, string[]>();
    for (const s of (readData(slipRows) ?? []).filter((s) => s.result_id === r.id)) byPosition.set(s.position, [...(byPosition.get(s.position) ?? []), s.application_id]);
    return { ...r, order: [...byPosition.entries()].sort((a, b) => a[0] - b[0]).map(([, ids]) => slipOf(ids)) };
  });
  const latest = drawn[0] ?? null;
  // The children in the draw, one slip per child or set of twins, in order of reference number: those it
  // is for now; once drawn and the list is published, those in the newest result (#282).
  const units = new Map<string, string[]>();
  for (const m of memberRows) units.set(m.unit, [...(units.get(m.unit) ?? []), m.application_id]);
  const now = [...units.values()].map(slipOf);
  const inDraw = (now.length > 0 || !latest ? now : latest.order).slice().sort((a, b) => (a.reference < b.reference ? -1 : a.reference > b.reference ? 1 : 0));

  // Whether a list is left to build, so the draw can still be held.
  const t = istToday();
  const page = scheme
    ? await readListPage(supabase, draw.scheme_id, draw.class_level_id, {
        steps: scheme.steps,
        today: `${t.year}-${String(t.month).padStart(2, "0")}-${String(t.day).padStart(2, "0")}`,
      })
    : null;
  const fixed = !page || page.next === null;
  const decides = can(actor, "pupils.admit");
  const block = { seatGroup: draw.seat_group as ListGroup, kind: draw.kind as DrawKind, points: draw.points };
  const className = readData(klass)?.name ?? "";
  const nameOf = (s: Slip) => s.names.join(" and ");

  return (
    <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
      <Link
        href={`/${school}/admissions/entry-level/draws?session=${session.session_id}&class=${draw.class_level_id}`}
        className="text-[15px] text-muted hover:text-text underline underline-offset-4 decoration-muted/40"
      >
        {words.back}
      </Link>
      <h1 className="mt-4 font-heading font-semibold text-text text-[40px] leading-[1.1] tracking-tight">
        {`${className} ${session.academic_sessions.name}: ${copy.block(block)}`}
      </h1>
      <p className="mt-2 text-[22px] text-text">{copy.draw.when(drawWhen(draw.held_at), draw.place)}</p>

      {draw.method !== "on_screen" ? (
        <p className={`mt-8 text-[18px] text-text ${PROSE}`}>{words.slipsMethod}</p>
      ) : (
        <div className="mt-8 grid gap-10 xl:grid-cols-2">
          <section className="flex flex-col gap-3" aria-labelledby="in-draw-heading">
            <h2 id="in-draw-heading" className="font-heading font-semibold text-text text-[26px] leading-[1.2]">
              {words.inDraw(inDraw.length)}
            </h2>
            <p className="text-[15px] text-muted">{words.inDrawHint}</p>
            <ul className="flex flex-col gap-1">
              {inDraw.map((s) => (
                <li key={s.reference} className="flex flex-wrap gap-x-4 text-[24px] leading-[1.35] text-text">
                  <span className="tabular-nums text-muted">{s.reference}</span>
                  <span>{nameOf(s)}</span>
                </li>
              ))}
            </ul>
          </section>

          <div className="flex flex-col gap-6">
            {latest ? (
              <section className="flex flex-col gap-3" aria-labelledby="drawn-heading">
                <h2 id="drawn-heading" className="font-heading font-semibold text-text text-[26px] leading-[1.2]">
                  {words.heading}
                </h2>
                <p className="text-[22px] text-text">{words.with(latest.seed ?? "", drawWhen(latest.held_at))}</p>
                <ol className="flex flex-col gap-2">
                  {latest.order.map((s, i) => (
                    <li key={s.reference} className="flex gap-4 text-[28px] leading-[1.3] text-text">
                      <span className="w-12 shrink-0 text-right font-semibold tabular-nums">{i + 1}.</span>
                      <span>
                        {nameOf(s)} <span className="text-[18px] tabular-nums text-muted">{s.reference}</span>
                      </span>
                    </li>
                  ))}
                </ol>
                <p className={`text-[15px] text-muted ${PROSE}`}>{words.check}</p>
                <p className="text-[15px] text-muted">{copy.result.video(latest.video)}</p>
                {latest.present ? <p className="text-[15px] text-muted">{copy.result.present(latest.present)}</p> : null}
              </section>
            ) : null}

            {fixed ? (
              <p className="text-[18px] text-text">{words.published}</p>
            ) : !decides ? (
              <p className="text-[15px] text-muted">{copy.adminNote}</p>
            ) : !drawDayReached(draw.held_at) ? (
              <p className="text-[18px] text-text">{words.notYet(drawDay(draw.held_at))}</p>
            ) : (
              <ScreenDraw school={school} drawId={draw.id} again={latest !== null} lastVideo={latest?.video ?? ""} terms={terms} />
            )}

            {drawn.length > 1 ? (
              <details className="text-[15px]">
                <summary className="min-h-[44px] cursor-pointer text-muted">{copy.result.earlier}</summary>
                <div className="mt-2 flex flex-col gap-4">
                  {drawn.slice(1).map((r, i) => (
                    <div key={r.id} className="flex flex-col gap-1">
                      <p className="text-muted">{copy.result.replaced(drawn[i]!.reason ?? "")}</p>
                      <p className="text-text">{words.with(r.seed ?? "", receivedAt(r.recorded_at))}</p>
                      <ol className="flex flex-col gap-1">
                        {r.order.map((s, n) => (
                          <li key={s.reference} className="text-[18px] text-text">
                            {n + 1}. {nameOf(s)}
                          </li>
                        ))}
                      </ol>
                    </div>
                  ))}
                </div>
              </details>
            ) : null}
          </div>
        </div>
      )}
    </section>
  );
}
