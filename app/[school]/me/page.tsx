import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import MyDetailsForm from "@/components/app/MyDetailsForm";
import { MY_DETAILS_COPY as COPY } from "@/components/app/my-details-copy";
import { formatIndianMobile } from "@/lib/contact";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { staffForPage } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";

// "My details" for a member of staff (#225), from the menu under their name:
// their name and phone, their sign-in email, and light or dark on this device.
// The [school] layout above has already turned away anyone not of the school.
export const metadata: Metadata = { title: `${COPY.title} — Rahat` };

export default async function MyDetailsPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const actor = await staffForPage(school);
  if (!actor) notFound();
  const {
    data: { user },
  } = await actor.supabase.auth.getUser();
  const me = readData(
    await actor.supabase.from("staff").select("full_name, phone").eq("id", actor.staffId).maybeSingle(),
  );

  return (
    <div className={`${PAGE_GUTTER} py-8 sm:py-12`}>
      <p>
        <Link href={`/${school}`} className="text-[15px] text-muted underline underline-offset-4 decoration-muted/40 hover:text-text">
          ← {COPY.back}
        </Link>
      </p>
      <h1 className="mt-3 font-heading font-semibold text-text text-[30px] sm:text-[36px] leading-[1.15]">{COPY.title}</h1>
      <p className={`mt-3 text-muted text-[17px] leading-[1.55] ${PROSE}`}>{COPY.intro}</p>
      <MyDetailsForm
        staff={{ name: me?.full_name ?? "", phone: me?.phone ? formatIndianMobile(me.phone) : null }}
        email={user?.email ?? null}
      />
    </div>
  );
}
