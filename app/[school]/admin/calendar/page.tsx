import type { Metadata } from "next";
import Link from "next/link";
import { receivedAt } from "@/lib/admissions/applications";
import { todayInIndia } from "@/lib/attendance/register";
import { readSessionCalendar } from "@/lib/calendar/read";
import { PROSE } from "@/lib/page-frame";
import { shownSession } from "@/lib/school/sessions";
import { LINK_SECONDS } from "@/lib/school/welcome-guide";
import { GUIDE_BUCKET } from "@/lib/school/welcome-guide-rules";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import { ADMIN_COPY } from "../copy";
import { isAdminOf, requireAdminSchool } from "../guard";
import { schoolWords } from "../school-words";
import SessionSwitcher from "../ui/SessionSwitcher";
import { countsView, monthsView } from "./build";
import CalendarManager, { type CalendarView } from "./CalendarManager";
import { calendarCopy } from "./copy";
import type { PlannerFileView } from "./view";

// Reading an uploaded planner is a model call of up to a minute or two, made
// by a server action of this page; it takes this page's limit (Next.js
// route segment config, maxDuration), set here to Vercel's default of five
// minutes so the reading's own two-minute cut-off is the one that applies.
export const maxDuration = 300;

// Calendar (the school calendar flow, step 1; migration 20261030140000): one
// session's calendar at a time, chosen like Classes and Sections (?session=).
// The admin starts it by choosing the school's Saturdays, gives a Class its
// own where it differs, and adds the days that break the week, by hand or
// from the school's year planner, which Rahat reads. This server page reads
// and counts; the client component changes things, through
// app/actions/setup-calendar.ts. Links to the planner's pages are made with
// the secret key only after the admin's own read has found them, and work for
// ten minutes, as the book lists' do.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ school: string }>;
}): Promise<Metadata> {
  const { school } = await params;
  return {
    title: (await isAdminOf(school)) ? ADMIN_COPY.titles.forArea("Calendar") : ADMIN_COPY.titles.refused,
  };
}

export default async function CalendarPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ session?: string | string[] }>;
}) {
  const { school } = await params;
  const { session: asked } = await searchParams;
  const found = await requireAdminSchool(school);
  const { terms } = await schoolWords(found.id);
  const copy = calendarCopy(terms);
  const supabase = await createClient();

  // Plain queries, no embeds: schools and academic_sessions point at each
  // other both ways, which PostgREST cannot tell apart.
  const [sessionsRes, schoolRes, classesRes] = await Promise.all([
    supabase
      .from("academic_sessions")
      .select("id, name, starts_on, ends_on")
      .eq("school_id", found.id)
      .order("starts_on", { ascending: false }),
    supabase.from("schools").select("current_session_id").eq("id", found.id).maybeSingle(),
    supabase.from("class_levels").select("id, name, sort_order").eq("school_id", found.id).order("sort_order"),
  ]);
  const sessions = (readData(sessionsRes) ?? []).map((s) => ({ id: s.id, name: s.name, startsOn: s.starts_on, endsOn: s.ends_on }));
  const currentId = readData(schoolRes)?.current_session_id ?? null;
  const classes = (readData(classesRes) ?? []).map((c) => ({ id: c.id, name: c.name }));
  const shown = shownSession(sessions, currentId, asked);

  const header = (
    <>
      <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{copy.title}</h1>
      <p className={`mt-4 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{copy.intro}</p>
    </>
  );

  if (!shown) {
    return (
      <div>
        {header}
        <p className={`mt-8 text-[18px] leading-[1.55] text-text ${PROSE}`}>
          {copy.noSession.body}{" "}
          <Link href={`/${found.slug}/admin/session`} className="underline underline-offset-4">
            {copy.noSession.link}
          </Link>
        </p>
      </div>
    );
  }

  const [read, filesRes] = await Promise.all([
    readSessionCalendar(supabase, found.id, shown.id),
    supabase
      .from("calendar_files")
      .select("file_id, n, storage_path, uploaded_at, erasing_since")
      .eq("school_id", found.id)
      .eq("session_id", shown.id)
      .order("uploaded_at", { ascending: false }),
  ]);
  const { calendar } = read;

  // The session's planner: each upload's pages, the newest upload first. A
  // page read in and claimed by the clock for erasing (audit F-096) keeps its
  // record here and is never linked again.
  const uploads = new Map<string, { uploadedAt: string; pages: { n: number; path: string; erased: boolean }[] }>();
  for (const f of readData(filesRes) ?? []) {
    const u = uploads.get(f.file_id) ?? { uploadedAt: f.uploaded_at, pages: [] };
    if (f.uploaded_at > u.uploadedAt) u.uploadedAt = f.uploaded_at;
    u.pages.push({ n: f.n, path: f.storage_path, erased: Boolean(f.erasing_since) });
    uploads.set(f.file_id, u);
  }
  const ordered = [...uploads.values()].sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
  const links = new Map<string, string>();
  const paths = ordered.flatMap((u) => u.pages.filter((p) => !p.erased).map((p) => p.path));
  if (paths.length > 0) {
    try {
      const { data } = await createAdminClient().storage.from(GUIDE_BUCKET).createSignedUrls(paths, LINK_SECONDS);
      for (const l of data ?? []) if (l.path && l.signedUrl) links.set(l.path, l.signedUrl);
    } catch (err) {
      console.error("[calendar] Couldn't make planner links:", err);
    }
  }
  const plannerFile = (u: (typeof ordered)[number]): PlannerFileView => ({
    uploadedWords: receivedAt(u.uploadedAt),
    erased: u.pages.some((p) => p.erased),
    pages: [...u.pages].sort((a, b) => a.n - b.n).map((p) => ({ n: p.n, url: p.erased ? null : (links.get(p.path) ?? null) })),
  });
  const className = new Map(classes.map((c) => [c.id, c.name] as const));

  const view: CalendarView = {
    today: todayInIndia(),
    session: { id: shown.id, name: shown.name, startsOn: shown.startsOn, endsOn: shown.endsOn },
    saturdays: calendar.saturdays,
    classWeeks: read.classWeeks
      .filter((w) => className.has(w.classLevelId))
      .map((w) => ({ id: w.id, classLevelId: w.classLevelId, className: className.get(w.classLevelId)!, saturdays: w.saturdays })),
    classes,
    months: monthsView(calendar, shown, classes, copy),
    counts: countsView(calendar, shown, classes, copy),
    planner: { current: ordered[0] ? plannerFile(ordered[0]) : null, earlier: ordered.slice(1).map(plannerFile) },
  };

  return (
    <div>
      {header}
      <p className={`mt-3 text-muted text-[15px] leading-[1.55] ${PROSE}`}>{copy.followed}</p>
      <SessionSwitcher
        sessions={sessions}
        shownId={shown.id}
        currentId={currentId}
        basePath={`/${found.slug}/admin/calendar`}
        label={copy.sessionLabel}
        currentMark={copy.currentMark}
        className="mt-8"
      />
      <CalendarManager key={shown.id} school={found.slug} view={view} terms={terms} />
    </div>
  );
}
