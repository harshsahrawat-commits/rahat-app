import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { UPDATES_WORDS as WORDS } from "@/lib/updates/words";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { staffForPage } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";

// "New updates in Rahat" for the school's staff (Harsh's answer F-285, 5
// December 2026; docs/adapting-plan.md, section 5.8, row F3): every update the
// Rahat team released for this school, newest first, each with its title, its
// date, whether it is a beta, and what changed. A new one also reaches the
// staff under For your information for 30 days, and that item opens this page.
//
// Which updates a person reads is the database's: my_rahat_updates()
// (migration 20261224130000) gives a member of the school's staff today the
// updates for everyone and for the staff, never one the team narrowed to the
// families. A person whose own feedback an update answers reads a thank-you on
// it, they alone (b68): my_rahat_update_thanks() (migration 20261224140000)
// gives each person only their own. The [school] layout above has already
// turned away anyone not of the school.
export const metadata: Metadata = { title: `${WORDS.heading} — Rahat` };

export default async function UpdatesPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const actor = await staffForPage(school);
  if (!actor) notFound();

  const [updates, thanks] = await Promise.all([
    actor.supabase.rpc("my_rahat_updates", { p_school: actor.schoolId, p_side: "staff" }).then(readData),
    // The updates that answer this person's own feedback (b68; migration 20261224140000).
    actor.supabase.rpc("my_rahat_update_thanks", { p_school: actor.schoolId, p_side: "staff" }).then(readData),
  ]);
  const thanked = new Set((thanks ?? []).map((t) => t.id));

  return (
    <div className={`${PAGE_GUTTER} py-8 sm:py-12`}>
      <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15]">{WORDS.heading}</h1>
      <p className={`mt-3 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{WORDS.lead}</p>
      {!updates || updates.length === 0 ? (
        <p className={`mt-8 text-[18px] leading-[1.55] text-muted ${PROSE}`}>{WORDS.none}</p>
      ) : (
        <ul className="mt-8 grid gap-5 xl:grid-cols-2">
          {updates.map((u) => (
            <li key={u.id} className="rounded-xl border border-border bg-surface p-5">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <h2 className="font-heading text-[22px] font-semibold leading-[1.3] text-text">{u.title}</h2>
                {u.release === "beta" ? (
                  <span className="rounded-full border border-border px-2.5 py-0.5 text-[14px] text-muted">
                    {WORDS.beta}
                  </span>
                ) : null}
              </div>
              <p className="mt-1 text-[15px] text-muted">
                {u.release === "beta" ? `${WORDS.releasedOn(u.released_at)} · ${WORDS.betaHint}` : WORDS.releasedOn(u.released_at)}
              </p>
              <p className="mt-3 whitespace-pre-line text-[18px] leading-[1.55] text-text">{u.words}</p>
              {thanked.has(u.id) ? <p className="mt-3 text-[16px] font-medium text-text">{WORDS.thanks}</p> : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
