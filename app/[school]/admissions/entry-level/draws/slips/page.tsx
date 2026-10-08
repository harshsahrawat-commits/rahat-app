import Link from "next/link";
import { notFound } from "next/navigation";
import RefusalView from "@/components/app/RefusalView";
import PrintButton from "@/app/[school]/admissions/poster/PrintButton";
import { drawWhen, type DrawKind } from "@/lib/admissions/entry-draws";
import type { ListGroup } from "@/lib/admissions/entry-lists";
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

export const metadata = { title: "Slips for the draw — Rahat" };

/**
 * The slips for one draw of lots (docs/admissions.md, step 19), to print, cut
 * and show the parents before they go into the box (Delhi's circular of 22
 * November 2025, paragraph 16): one slip per child, or per set of twins, with
 * the name and the reference. Printing leaves only the slips, black on white.
 * Once the draw has a result, its slips are the children in the newest one;
 * the children the draw is for now come from the next list to build, which
 * after publishing no longer holds them (#282). For whoever admits children
 * and the admin; everyone else on staff is told who the page is for (#228). The draw (?draw=) is read through the person's
 * own client, so a draw of another school is not found.
 */
export default async function SlipsPage({ params, searchParams }: { params: Promise<{ school: string }>; searchParams: Promise<{ draw?: string | string[] }> }) {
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
      .select("id, scheme_id, class_level_id, seat_group, kind, points, held_at, place, entry_schemes!inner(session_id, academic_sessions!inner(name))")
      .eq("id", drawId)
      .eq("school_id", schoolId)
      .maybeSingle(),
  );
  if (!draw) notFound();
  const [settings, klass, members, newest] = await Promise.all([
    readSchoolSettings(supabase, schoolId),
    supabase.from("class_levels").select("name").eq("id", draw.class_level_id).single(),
    supabase.rpc("entry_draw_members", { p_draw_id: draw.id }),
    supabase.from("entry_draw_results").select("id").eq("draw_id", draw.id).order("recorded_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const copy = drawsCopy(termsFor(settings));
  const result = readData(newest);
  // A held draw's slips: the children in its newest result, a set of twins sharing a place (#282).
  const drawnRows = result ? (readData(await supabase.from("entry_draw_slips").select("application_id, position").eq("result_id", result.id)) ?? []) : [];
  const memberRows = result ? drawnRows.map((s) => ({ application_id: s.application_id, unit: String(s.position) })) : (readData(members) ?? []);
  const appIds = memberRows.map((m) => m.application_id);
  const apps =
    readData(appIds.length ? await supabase.from("admission_applications").select("id, reference, first_name, last_name").in("id", appIds) : { data: [], error: null }) ?? [];
  const units = new Map<string, { name: string; reference: string }[]>();
  for (const m of memberRows) {
    const a = apps.find((x) => x.id === m.application_id);
    if (a) units.set(m.unit, [...(units.get(m.unit) ?? []), { name: [a.first_name, a.last_name].filter(Boolean).join(" "), reference: a.reference }]);
  }
  const slips = [...units.values()]
    .map((children) => children.sort((x, y) => x.name.localeCompare(y.name, "en-IN")))
    .sort((x, y) => x[0]!.name.localeCompare(y[0]!.name, "en-IN"));
  const block = { seatGroup: draw.seat_group as ListGroup, kind: draw.kind as DrawKind, points: draw.points };
  const session = (draw.entry_schemes as unknown as { academic_sessions: { name: string } }).academic_sessions.name;
  const className = readData(klass)?.name ?? "";
  const label = `${className} ${session} · ${copy.block(block)}`;

  return (
    <section className={`${PAGE_GUTTER} py-12 md:py-16`}>
      <style>{PRINT_STYLE}</style>
      <Link
        href={`/${school}/admissions/entry-level/draws?session=${(draw.entry_schemes as unknown as { session_id: string }).session_id}&class=${draw.class_level_id}`}
        className="text-[15px] text-muted hover:text-text underline underline-offset-4 decoration-muted/40"
      >
        {copy.slipsPage.back}
      </Link>
      <h1 className="mt-4 font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{copy.slipsPage.title}</h1>
      <p className="mt-2 text-[18px] text-text">{label}</p>
      <p className="text-[18px] text-text">{copy.draw.when(drawWhen(draw.held_at), draw.place)}</p>
      <p className={`mt-3 text-[15px] text-muted ${PROSE}`}>{copy.slipsPage.intro}</p>
      <div className="mt-4">
        <PrintButton>{copy.slipsPage.print}</PrintButton>
      </div>
      {/* Printed, like the QR poster: black on white whatever the screen's colours. */}
      <div className="slips-sheet mt-8 grid grid-cols-[repeat(auto-fill,minmax(18rem,1fr))] gap-0 bg-white text-[#1d1214]">
        {slips.map((children) => (
          <div key={children.map((c) => c.reference).join(":")} className="flex min-h-[8rem] flex-col justify-center gap-1 border border-dashed border-[#1d1214] p-5 text-center">
            <p className="text-[15px]">{label}</p>
            <p className="text-[26px] font-semibold leading-[1.2]">{children.map((c) => c.name).join(" and ")}</p>
            <p className="text-[15px] tabular-nums">{children.map((c) => c.reference).join(" · ")}</p>
            {children.length > 1 ? <p className="text-[15px] font-medium">{copy.slipsPage.twins}</p> : null}
          </div>
        ))}
      </div>
    </section>
  );
}

const PRINT_STYLE = `
@media print {
  @page { size: A4 portrait; margin: 12mm; }
  html, body { background: #ffffff !important; }
  body * { visibility: hidden !important; }
  .slips-sheet, .slips-sheet * { visibility: visible !important; }
  .slips-sheet {
    position: absolute !important; left: 0; top: 0; width: 100% !important; margin: 0 !important;
    grid-template-columns: repeat(3, 1fr) !important;
    -webkit-print-color-adjust: exact; print-color-adjust: exact;
  }
  .slips-sheet > div { break-inside: avoid; }
}
`;
