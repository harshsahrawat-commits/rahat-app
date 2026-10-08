/**
 * Reading an entry Class's draws of lots (docs/admissions.md, steps 19 and
 * 20): each draw scheduled for its list, with when, where and how (slips or
 * on screen), the notice it sent, the
 * children it is for now (one slip per child or set of twins) and every
 * result recorded for it, newest first; and the draws the list needs that are
 * not scheduled yet. Read through the person's own client: the school's admin
 * and whoever holds "admit children". A failed read throws (readData).
 */

import type { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import { blockKey, blocksNeeded, compareBlocks, type DrawBlock, type DrawKind, type DrawMethod, type Slip } from "./entry-draws";
import type { ListEntry, ListGroup } from "./entry-lists";
import type { ClassSeats } from "./entry-scheme-rules";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

export type DrawResultView = {
  id: string;
  heldAt: string;
  video: string;
  present: string | null;
  reason: string | null;
  recordedBy: string | null;
  recordedAt: string;
  /** The number a draw held on screen was drawn with; null for slips. */
  seed: string | null;
  /** The slips in the order drawn. */
  order: Slip[];
};

export type DrawView = {
  id: string;
  block: DrawBlock;
  heldAt: string;
  place: string;
  method: DrawMethod;
  scheduledBy: string | null;
  notice: { sent: number; failed: number; at: string } | null;
  /** The slips the draw is for now: one per child, or per set of twins. */
  slips: Slip[];
  /** Every result recorded, newest first; the first counts. */
  results: DrawResultView[];
};

export type DrawsPage = {
  draws: DrawView[];
  /** Draws the list needs now with none waiting to be held. */
  toSchedule: DrawBlock[];
};

const childName = (a: { first_name: string; last_name: string | null }) => [a.first_name, a.last_name].filter(Boolean).join(" ");

export async function readDrawsPage(
  supabase: ServerSupabase,
  schemeId: string,
  klass: Pick<ClassSeats, "classLevelId" | "generalFill" | "groups">,
  entries: readonly ListEntry[],
): Promise<DrawsPage> {
  const [drawsResult, appsResult, twinsResult] = await Promise.all([
    supabase
      .from("entry_draws")
      .select("id, seat_group, kind, points, held_at, place, method, scheduled_by, scheduled_at, notice_sent, notice_failed, noticed_at")
      .eq("scheme_id", schemeId)
      .eq("class_level_id", klass.classLevelId)
      .order("scheduled_at", { ascending: false }),
    supabase.from("admission_applications").select("id, reference, first_name, last_name").eq("entry_scheme_id", schemeId).eq("class_level_id", klass.classLevelId),
    supabase.from("entry_twins").select("application_id, twin_set").eq("scheme_id", schemeId).eq("class_level_id", klass.classLevelId),
  ]);
  const drawRows = readData(drawsResult) ?? [];
  const apps = new Map((readData(appsResult) ?? []).map((a) => [a.id, a]));
  const setOf = new Map((readData(twinsResult) ?? []).map((t) => [t.application_id, t.twin_set]));
  const ids = drawRows.map((d) => d.id);

  const [resultsResult, ...memberResults] = await Promise.all([
    ids.length
      ? supabase
          .from("entry_draw_results")
          .select("id, draw_id, held_at, video, present, reason, recorded_by, recorded_at, seed")
          .in("draw_id", ids)
          .order("recorded_at", { ascending: false })
      : Promise.resolve({ data: [], error: null }),
    ...ids.map((id) => supabase.rpc("entry_draw_members", { p_draw_id: id })),
  ]);
  const resultRows = readData(resultsResult) ?? [];
  const resultIds = resultRows.map((r) => r.id);
  const staffIds = [...new Set([...drawRows.map((d) => d.scheduled_by), ...resultRows.map((r) => r.recorded_by)].filter((x): x is string => Boolean(x)))];
  const [slipsResult, staffResult] = await Promise.all([
    resultIds.length
      ? supabase.from("entry_draw_slips").select("result_id, application_id, position").in("result_id", resultIds)
      : Promise.resolve({ data: [], error: null }),
    staffIds.length ? supabase.from("staff").select("id, full_name").in("id", staffIds) : Promise.resolve({ data: [], error: null }),
  ]);
  const slipRows = readData(slipsResult) ?? [];
  const staffName = (id: string | null) => (id ? ((readData(staffResult) ?? []).find((s) => s.id === id)?.full_name ?? null) : null);

  // A slip: the applications on it, named in order, with their references.
  const slipOf = (key: string, applicationIds: string[]): Slip => {
    const named = applicationIds
      .map((id) => apps.get(id))
      .filter((a): a is NonNullable<typeof a> => Boolean(a))
      .sort((a, b) => childName(a).localeCompare(childName(b), "en-IN"));
    return { key, names: named.map(childName), references: named.map((a) => a.reference) };
  };

  const draws = drawRows.map((d, i): DrawView => {
    const members = readData(memberResults[i]!) ?? [];
    const units = new Map<string, string[]>();
    for (const m of members) units.set(m.unit, [...(units.get(m.unit) ?? []), m.application_id]);
    const slips = [...units.values()].map((appIds) => slipOf(appIds[0]!, appIds)).sort((a, b) => (a.names[0] ?? "").localeCompare(b.names[0] ?? "", "en-IN"));
    const results = resultRows
      .filter((r) => r.draw_id === d.id)
      .map((r): DrawResultView => {
        const byPosition = new Map<number, string[]>();
        for (const s of slipRows.filter((s) => s.result_id === r.id)) byPosition.set(s.position, [...(byPosition.get(s.position) ?? []), s.application_id]);
        return {
          id: r.id,
          heldAt: r.held_at,
          video: r.video,
          present: r.present,
          reason: r.reason,
          recordedBy: staffName(r.recorded_by),
          recordedAt: r.recorded_at,
          seed: r.seed,
          order: [...byPosition.entries()].sort((a, b) => a[0] - b[0]).map(([, appIds]) => slipOf(setOf.get(appIds[0]!) ?? appIds[0]!, appIds)),
        };
      });
    return {
      id: d.id,
      block: { seatGroup: d.seat_group as ListGroup, kind: d.kind as DrawKind, points: d.points },
      heldAt: d.held_at,
      place: d.place,
      method: d.method as DrawMethod,
      scheduledBy: staffName(d.scheduled_by),
      notice: d.noticed_at ? { sent: d.notice_sent ?? 0, failed: d.notice_failed ?? 0, at: d.noticed_at } : null,
      slips,
      results,
    };
  });

  const fills = (g: ListGroup) => (g === "general" ? klass.generalFill : (klass.groups.find((x) => x.kind === g)?.fill === "lottery" ? "lottery" : "points"));
  // As the lists page shows the groups; a block drawn again shows its newest draw first (the read's order, which the sort keeps).
  draws.sort((a, b) => compareBlocks(a.block, b.block));
  const waiting = new Set(draws.filter((d) => d.results.length === 0).map((d) => blockKey(d.block)));
  return { draws, toSchedule: blocksNeeded(entries, fills).filter((b) => !waiting.has(blockKey(b))) };
}
