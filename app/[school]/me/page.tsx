import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import AwaySwitch from "@/components/app/AwaySwitch";
import MyDetailsForm from "@/components/app/MyDetailsForm";
import { MY_DETAILS_COPY as COPY } from "@/components/app/my-details-copy";
import { AWAY_SWITCH_COPY, awayStatus, mayTurnOn, readAwaySwitch } from "@/lib/agent/away-switch";
import { formatIndianMobile } from "@/lib/contact";
import { HABITS_PAGE_COPY } from "@/lib/habits/arrangement";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { PAY_WORDS } from "@/lib/pay/words";
import { STAFF_PAGE_WORDS } from "@/lib/staff-page/words";
import { staffForPage } from "@/lib/school/staff-actor";
import { WORKSPACE_BUCKET } from "@/lib/documents/rules";
import { createAdminClient } from "@/lib/supabase/admin";
import { readData } from "@/lib/supabase/read-guard";
import { MARKER_COOKIE } from "@/lib/supabase/session-cookies";
import { istDayOf } from "@/lib/admissions/status-view";
import { todayInIndia } from "@/lib/attendance/register";
import { schoolWords } from "../admin/school-words";
import GiveNotice from "./GiveNotice";
import SignaturePhoto from "./SignaturePhoto";

// "My details" for a member of staff (#225), from the menu under their name:
// their name and phone, and their sign-in email; and the way to "How Rahat
// arranges your screens" (habits, capability 4: reached from here, not from a
// row of the side menu, so its foot stays short); and "Let Rahat work while
// I'm gone" (the Rahat bar, step 18a, lib/agent/away-switch.ts), whose
// switch is offered only on a device where they ticked "Remember device";
// and "Your signature", the photo of their handwritten signature Rahat places
// on a document they sign in Rahat (the signing tail's S2); "Your page", the
// way to their own staff page that every colleague sees (lib/staff-page); and "Your pay",
// the way to My pay, their own salary a month at a time (docs/pay.md); and
// "Leaving the school", where they give notice of their last day
// (./GiveNotice.tsx; docs/leaving-plan.md, Part 1).
// The [school] layout above has already turned away anyone not of the school.
export const metadata: Metadata = { title: `${COPY.title} — Rahat` };

export default async function MyDetailsPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const actor = await staffForPage(school);
  if (!actor) notFound();
  const {
    data: { user },
  } = await actor.supabase.auth.getUser();
  const [meRead, away, photoRead, noticeRead, { settings, terms }] = await Promise.all([
    actor.supabase.from("staff").select("full_name, phone, joined_on, left_on, kind_id").eq("id", actor.staffId).maybeSingle(),
    readAwaySwitch(actor.supabase, actor.schoolId),
    actor.supabase.rpc("my_signature_image", { p_school_id: actor.schoolId }),
    // Their open notice, if any: at most one (staff_leaving_notices_one_open).
    actor.supabase
      .from("staff_leaving_notices")
      .select("id, last_day, note, given_at")
      .eq("school_id", actor.schoolId)
      .eq("staff_id", actor.staffId)
      .is("taken_back_at", null)
      .is("settled_at", null)
      .maybeSingle(),
    schoolWords(actor.schoolId),
  ]);
  const me = readData(meRead);
  const open = readData(noticeRead);
  // Their kind's own notice days, where it has one (audit F-153); else the school's.
  const kindNotice = me?.kind_id
    ? (readData(await actor.supabase.from("staff_kinds").select("notice_days").eq("id", me.kind_id).eq("school_id", actor.schoolId).maybeSingle())?.notice_days ?? null)
    : null;
  const photoUrl = await signaturePhotoUrl(readData(photoRead)?.[0]?.storage_path ?? null);
  const marker = (await cookies()).get(MARKER_COOKIE)?.value;
  const now = new Date();

  return (
    <div className={`${PAGE_GUTTER} py-8 sm:py-12`}>
      <p>
        <Link href={`/${school}`} className="text-[15px] text-muted underline underline-offset-4 decoration-muted/40 hover:text-text">
          ← {COPY.back}
        </Link>
      </p>
      <h1 className="mt-3 font-heading font-semibold text-text text-[32px] leading-[1.15]">{COPY.title}</h1>
      <p className={`mt-3 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{COPY.intro}</p>
      <MyDetailsForm
        staff={{ name: me?.full_name ?? "", phone: me?.phone ? formatIndianMobile(me.phone) : null }}
        email={user?.email ?? null}
      />
      <SignaturePhoto school={school} url={photoUrl} />
      <section aria-labelledby="own-page" className="mt-12">
        <h2 id="own-page" className="font-heading font-semibold text-text text-[22px] leading-tight">
          {STAFF_PAGE_WORDS.myDetails.heading}
        </h2>
        <p className={`mt-2 text-muted text-[15px] leading-[1.5] ${PROSE}`}>{STAFF_PAGE_WORDS.myDetails.hint(terms)}</p>
        <p className="mt-3">
          <Link
            href={`/${school}/staff/${actor.staffId}`}
            className="inline-flex min-h-[44px] items-center text-[16px] font-medium text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary"
          >
            {STAFF_PAGE_WORDS.myDetails.open}
          </Link>
        </p>
      </section>
      <section aria-labelledby="pay" className="mt-12">
        <h2 id="pay" className="font-heading font-semibold text-text text-[22px] leading-tight">
          {PAY_WORDS.fromMyDetails.heading}
        </h2>
        <p className={`mt-2 text-muted text-[15px] leading-[1.5] ${PROSE}`}>{PAY_WORDS.fromMyDetails.hint}</p>
        <p className="mt-3">
          <Link
            href={`/${school}/pay`}
            className="inline-flex min-h-[44px] items-center text-[16px] font-medium text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary"
          >
            {PAY_WORDS.fromMyDetails.open}
          </Link>
        </p>
      </section>
      {away ? (
        <section aria-labelledby="away" className="mt-12">
          <h2 id="away" className="font-heading font-semibold text-text text-[22px] leading-tight">
            {AWAY_SWITCH_COPY.heading}
          </h2>
          <p className={`mt-2 text-muted text-[15px] leading-[1.5] ${PROSE}`}>{AWAY_SWITCH_COPY.hint}</p>
          <AwaySwitch school={school} on={away.on} status={awayStatus(away, now)} canTurnOn={mayTurnOn(away, marker, now)} />
          <p className={`mt-3 text-muted text-[15px] leading-[1.5] ${PROSE}`}>{AWAY_SWITCH_COPY.endsItself}</p>
          <p className="mt-3">
            <Link
              href={`/${school}/chats?view=scheduled`}
              className="inline-flex min-h-[44px] items-center text-[16px] font-medium text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary"
            >
              {AWAY_SWITCH_COPY.tasks}
            </Link>
          </p>
        </section>
      ) : null}
      <section aria-labelledby="arranges" className="mt-12">
        <h2 id="arranges" className="font-heading font-semibold text-text text-[22px] leading-tight">
          {HABITS_PAGE_COPY.fromMyDetails.heading}
        </h2>
        <p className={`mt-2 text-muted text-[15px] leading-[1.5] ${PROSE}`}>{HABITS_PAGE_COPY.fromMyDetails.hint}</p>
        <p className="mt-3">
          <Link
            href={`/${school}/me/habits`}
            className="inline-flex min-h-[44px] items-center text-[16px] font-medium text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary"
          >
            {HABITS_PAGE_COPY.fromMyDetails.open}
          </Link>
        </p>
      </section>
      <GiveNotice
        school={school}
        today={todayInIndia(now)}
        noticeDays={kindNotice ?? settings.staffNoticeDays}
        joinedOn={me?.joined_on ?? null}
        leftOn={me?.left_on ?? null}
        notice={open ? { id: open.id, lastDay: open.last_day, note: open.note, givenOn: istDayOf(open.given_at) } : null}
      />
    </div>
  );
}

/** A ten-minute link to show the person their own signature photo; none when it can't be made, and the page says there is no photo shown. */
async function signaturePhotoUrl(path: string | null): Promise<string | null> {
  if (!path) return null;
  try {
    const { data, error } = await createAdminClient().storage.from(WORKSPACE_BUCKET).createSignedUrl(path, 600);
    if (error || !data) throw error ?? new Error("no link");
    return data.signedUrl;
  } catch (error) {
    console.error("[me] couldn't show the signature photo:", error);
    return null;
  }
}
