import type { Metadata } from "next";
import { receivedAt } from "@/lib/admissions/applications";
import { PROSE } from "@/lib/page-frame";
import { LINK_SECONDS, readBookLists, readGuide, type BookList } from "@/lib/school/welcome-guide";
import { GUIDE_BUCKET } from "@/lib/school/welcome-guide-rules";
import { createAdminClient } from "@/lib/supabase/admin";
import { readData } from "@/lib/supabase/read-guard";
import { createClient } from "@/lib/supabase/server";
import { DEFAULT_TERMS } from "@/lib/terms";
import { ADMIN_COPY } from "../copy";
import { isAdminOf, requireAdminSchool } from "../guard";
import { schoolWords } from "../school-words";
import { welcomeGuideCopy } from "./copy";
import WelcomeGuideManager, { type GuideClass, type GuideList } from "./WelcomeGuideManager";

// The welcome guide, /<school>/admin/guide (docs/admissions.md, step 10): the four parts the admin
// writes and each Class's book list, the newest first with the earlier ones
// as records. This server page only reads; the client component saves and
// uploads. Links to the book lists' pages are made with the secret key only
// after the admin's own read has found them, and work for ten minutes.
export async function generateMetadata({ params }: { params: Promise<{ school: string }> }): Promise<Metadata> {
  const { school } = await params;
  return {
    title: (await isAdminOf(school)) ? ADMIN_COPY.titles.forArea(welcomeGuideCopy(DEFAULT_TERMS).title) : undefined,
  };
}

export default async function WelcomeGuidePage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const found = await requireAdminSchool(school);
  const { terms } = await schoolWords(found.id);
  const copy = welcomeGuideCopy(terms);
  const supabase = await createClient();

  const [guide, lists, classesRes] = await Promise.all([
    readGuide(supabase, found.id),
    readBookLists(supabase, found.id),
    supabase.from("class_levels").select("id, name").eq("school_id", found.id).order("sort_order").order("name"),
  ]);
  const classes = readData(classesRes) ?? [];

  const paths = [...lists.values()].flatMap((l) => [...(l.current?.pages ?? []), ...l.earlier.flatMap((e) => e.pages)].map((p) => p.path));
  const links = new Map<string, string>();
  if (paths.length > 0) {
    try {
      const { data } = await createAdminClient().storage.from(GUIDE_BUCKET).createSignedUrls(paths, LINK_SECONDS);
      for (const l of data ?? []) if (l.path && l.signedUrl) links.set(l.path, l.signedUrl);
    } catch (err) {
      console.error("[welcome-guide] Couldn't make book list links:", err);
    }
  }
  const forPage = (list: BookList): GuideList => ({
    uploadedWords: receivedAt(list.uploadedAt),
    pages: list.pages.map((p) => ({ n: p.n, url: links.get(p.path) ?? null })),
  });
  const guideClasses: GuideClass[] = classes.map((c) => {
    const own = lists.get(c.id);
    return { id: c.id, name: c.name, current: own?.current ? forPage(own.current) : null, earlier: (own?.earlier ?? []).map(forPage) };
  });

  return (
    <div>
      <h1 className="font-heading font-semibold text-text text-[30px] sm:text-[36px] leading-[1.15] tracking-tight">{copy.title}</h1>
      <p className={`mt-4 text-muted text-[17px] sm:text-[18px] leading-[1.55] ${PROSE}`}>{copy.intro}</p>
      <p className={`mt-3 text-[15px] leading-[1.5] text-text ${PROSE}`}>{copy.notYet}</p>
      <WelcomeGuideManager
        school={found.slug}
        terms={terms}
        guide={{ timings: guide.timings, first_day: guide.first_day, uniform: guide.uniform, contacts: guide.contacts }}
        lastSaved={guide.updatedAt ? receivedAt(guide.updatedAt) : null}
        classes={guideClasses}
      />
    </div>
  );
}
