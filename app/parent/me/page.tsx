import type { Metadata } from "next";
import Link from "next/link";
import MyDetailsForm from "@/components/app/MyDetailsForm";
import { MY_DETAILS_COPY as COPY } from "@/components/app/my-details-copy";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";

// "My details" on the parent side (#225), from the menu under their name: the
// address they sign in with, and light or dark on this device. A parent's name
// and phone are the school's record; the page says so. The parent layout above
// sends anyone not signed in to sign in. Like every parent page it reads
// nothing itself (parent-view.test.ts): the form asks for the sign-in address.
export const metadata: Metadata = { title: `${COPY.title} — Rahat` };

export default function ParentMyDetailsPage() {
  return (
    <div className={`${PAGE_GUTTER} py-8 sm:py-12`}>
      <p>
        <Link href="/parent" className="text-[15px] text-muted underline underline-offset-4 decoration-muted/40 hover:text-text">
          ← {COPY.back}
        </Link>
      </p>
      <h1 className="mt-3 font-heading font-semibold text-text text-[30px] sm:text-[36px] leading-[1.15]">{COPY.title}</h1>
      <p className={`mt-3 text-muted text-[17px] leading-[1.55] ${PROSE}`}>{COPY.intro}</p>
      <MyDetailsForm staff={null} />
    </div>
  );
}
