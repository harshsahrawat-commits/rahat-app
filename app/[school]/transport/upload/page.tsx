import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { transportForPage } from "@/lib/transport/reads";
import { UPLOAD_WORDS as words } from "@/lib/transport/upload-words";
import { TRANSPORT_WORDS } from "@/lib/transport/words";
import UploadBuses from "./UploadBuses";

// Upload (docs/transport.md, "A school's sheet"): a school that joins brings
// in the buses it already runs from one Excel file, checked before anything is
// saved. Only for whoever keeps transport and the admin (transportForPage()).
export const metadata: Metadata = { title: `${words.title} — Rahat` };

// A large school's sheet is saved bus by bus and stop by stop.
export const maxDuration = 300;

export default async function UploadPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const actor = await transportForPage(school);
  if (!actor) notFound();

  return (
    <div className={`${PAGE_GUTTER} py-8 sm:py-12`}>
      <p>
        <a href={`/${school}/transport`} className="text-[15px] text-muted underline underline-offset-4 decoration-muted/40 hover:text-text">
          ← {TRANSPORT_WORDS.title}
        </a>
      </p>
      <h1 className="mt-3 font-heading font-semibold text-text text-[32px] leading-[1.15]">{words.title}</h1>
      <p className={`mt-3 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{words.intro}</p>
      <UploadBuses school={school} />
    </div>
  );
}
