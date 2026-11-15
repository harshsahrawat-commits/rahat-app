import type { Metadata } from "next";
import Link from "next/link";
import { PROSE } from "@/lib/page-frame";
import { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import { shortTime } from "@/lib/timetable/times";
import { ADMIN_COPY } from "../copy";
import { isAdminOf, requireAdminSchool } from "../guard";
import { readSessions } from "../structure-reads";
import SessionSwitcher from "../ui/SessionSwitcher";
import { timetableCopy } from "./copy";
import TimetableManager from "./TimetableManager";

// School set-up › Timetable (docs/timetable.md): the bell times of the
// session shown (?session=, else the current one), in the order they ring,
// and the school's rooms, which every session shares. Changes are made by the
// client component; this server page only reads.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ school: string }>;
}): Promise<Metadata> {
  const { school } = await params;
  return {
    title: (await isAdminOf(school)) ? ADMIN_COPY.titles.forArea(timetableCopy().title) : undefined,
  };
}

const LINK = "text-text underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-muted";

export default async function TimetablePage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ session?: string | string[] }>;
}) {
  const { school } = await params;
  const { session: asked } = await searchParams;
  const found = await requireAdminSchool(school);
  const copy = timetableCopy();
  const supabase = await createClient();
  const base = `/${found.slug}/admin`;

  const [sessions, roomsRes] = await Promise.all([
    readSessions(supabase, found.id, asked),
    supabase.from("rooms").select("id, name").eq("school_id", found.id).order("name"),
  ]);
  const shown = sessions.shown;
  const rooms = (readData(roomsRes) ?? []).map((r) => ({ id: r.id, name: r.name }));

  if (!shown) {
    return (
      <div>
        <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{copy.title}</h1>
        <p className={`mt-4 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{copy.intro}</p>
        <p className="mt-10 text-[15px] leading-[1.55] text-muted">
          {copy.noSession}{" "}
          <Link href={`${base}/session`} className={LINK}>
            {copy.noSessionLink}
          </Link>
        </p>
      </div>
    );
  }

  const periodsRes = await supabase
    .from("timetable_periods")
    .select("id, name, starts_at, ends_at")
    .eq("school_id", found.id)
    .eq("session_id", shown.id)
    .order("starts_at");
  const periods = (readData(periodsRes) ?? []).map((p) => ({
    id: p.id,
    name: p.name,
    startsAt: shortTime(p.starts_at),
    endsAt: shortTime(p.ends_at),
  }));

  return (
    <div>
      <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{copy.title}</h1>
      <p className={`mt-4 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{copy.intro}</p>

      {sessions.sessions.length > 1 ? (
        <SessionSwitcher
          sessions={sessions.sessions}
          shownId={shown.id}
          currentId={sessions.currentId}
          basePath={`${base}/timetable`}
          label={copy.sessionNav}
          currentMark={copy.currentMark}
          className="mt-8"
        />
      ) : (
        <p className="mt-8 text-[15px] text-muted">
          {shown.id === sessions.currentId ? `${shown.name} ${copy.currentMark}` : shown.name}
        </p>
      )}

      <TimetableManager school={found.slug} session={{ id: shown.id, name: shown.name }} periods={periods} rooms={rooms} />
    </div>
  );
}
