import Link from "next/link";
import { notFound } from "next/navigation";
import RefusalView from "@/components/app/RefusalView";
import { addressInWords, applyAddress, qrPath } from "@/lib/admissions/poster";
import { appUrl } from "@/lib/app-url";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { can } from "@/lib/permissions/check";
import { isAdminRole } from "@/lib/roles";
import { refusalWords } from "@/lib/school/refusal";
import { signedInAs } from "@/lib/school/signed-in-as";
import { staffForPage } from "@/lib/school/staff-actor";
import { readSchoolSettings } from "@/lib/settings/read";
import { readData } from "@/lib/supabase/read-guard";
import { termsFor } from "@/lib/terms";
import { posterCopy } from "./copy";
import PrintButton from "./PrintButton";

export const metadata = { title: "QR poster — Rahat" };

/**
 * A school's QR poster (docs/admissions.md, step 5): an A4 sheet with the
 * school's name, "Apply for admission", the QR code that opens its public
 * admission form (/apply/<school>) and the address typed out, for the office
 * to print and put up. The code is drawn on the server (lib/admissions/
 * poster.ts); printing leaves only the sheet, in black on white whatever the
 * screen's theme.
 *
 * For the same people as Admissions settings: the school's admin and whoever
 * holds "admit children" (pupils.admit). A school's web address is fixed once
 * it exists (schools_address_fixed, #131), so a printed code keeps working.
 */
export default async function AdmissionsPosterPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const actor = await staffForPage(school);
  if (!actor) notFound();

  if (!isAdminRole(actor.role) && !can(actor, "pupils.admit")) {
    const {
      data: { user },
    } = await actor.supabase.auth.getUser();
    const who = user ? await signedInAs(actor.supabase, user.id, actor.schoolId) : ({ as: "unknown" } as const);
    return <RefusalView words={refusalWords({ why: "admissions_only" }, who)} />;
  }

  const [settings, schoolRow] = await Promise.all([
    readSchoolSettings(actor.supabase, actor.schoolId),
    actor.supabase.from("schools").select("name, slug").eq("id", actor.schoolId).maybeSingle(),
  ]);
  const found = readData(schoolRow);
  if (!found) notFound();
  const copy = posterCopy(termsFor(settings));
  const address = applyAddress(appUrl(), found.slug);
  const typed = addressInWords(address);
  const code = qrPath(address);

  return (
    <section className={`${PAGE_GUTTER} py-12 md:py-16`}>
      {/* Printing leaves only the sheet, full size on A4. */}
      <style>{PRINT_STYLE}</style>
      <Link
        href={`/${school}/admissions/settings`}
        className="text-[15px] text-muted hover:text-text underline underline-offset-4 decoration-muted/40"
      >
        {copy.back}
      </Link>
      <div className="mt-4 grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,560px)] lg:items-start">
        <div className="flex flex-col gap-4">
          <h1 className="font-heading font-semibold text-text text-[28px] md:text-[36px] leading-[1.15] tracking-tight">
            {copy.title}
          </h1>
          <p className={`text-muted text-[16px] leading-[1.55] ${PROSE}`}>{copy.intro}</p>
          <p className={`text-text text-[16px] leading-[1.55] ${PROSE}`}>{copy.address(typed)}</p>
          <p className={`text-muted text-[15px] leading-[1.55] ${PROSE}`}>{copy.follows}</p>
          <div className="mt-2 flex flex-col items-start gap-2">
            <PrintButton>{copy.print}</PrintButton>
            <p className="text-[13px] text-muted">{copy.printHint}</p>
          </div>
        </div>

        <figure aria-label={copy.previewLabel} className="w-full max-w-[560px]">
          <div
            className="poster-sheet relative flex aspect-[210/297] w-full flex-col items-center rounded-sm border border-border bg-white text-center shadow-md [container-type:inline-size]"
            style={{ color: "#1d1214", padding: "9cqw 8cqw 6cqw" }}
          >
            <p className="font-semibold leading-[1.15]" style={{ fontSize: "5.4cqw" }}>
              {found.name}
            </p>
            <p className="font-heading font-semibold leading-[1.1]" style={{ fontSize: "9.5cqw", marginTop: "3cqw" }}>
              {copy.poster.title}
            </p>
            <p style={{ fontSize: "3.6cqw", marginTop: "4cqw" }}>{copy.poster.scan}</p>
            <svg
              viewBox={`0 0 ${code.size} ${code.size}`}
              role="img"
              aria-label={copy.poster.codeLabel(typed)}
              shapeRendering="crispEdges"
              style={{ width: "64cqw", height: "64cqw", marginTop: "2cqw" }}
            >
              <rect width={code.size} height={code.size} fill="#ffffff" />
              <path d={code.d} fill="#000000" />
            </svg>
            <p style={{ fontSize: "3cqw", marginTop: "2cqw", color: "#5c4a4d" }}>{copy.poster.orType}</p>
            <p className="font-semibold [overflow-wrap:anywhere]" style={{ fontSize: "4.4cqw", marginTop: "0.8cqw" }}>
              {typed}
            </p>
            <p className="leading-[1.4]" style={{ fontSize: "3cqw", marginTop: "4cqw", maxWidth: "70cqw", color: "#5c4a4d" }}>
              {copy.poster.note}
            </p>
            <p className="absolute font-semibold" style={{ bottom: "4cqw", fontSize: "2.4cqw", color: "#8a7a7c" }}>
              {copy.poster.by}
            </p>
          </div>
        </figure>
      </div>
    </section>
  );
}

const PRINT_STYLE = `
@media print {
  @page { size: A4 portrait; margin: 0; }
  html, body { background: #ffffff !important; }
  body * { visibility: hidden !important; }
  .poster-sheet, .poster-sheet * { visibility: visible !important; }
  .poster-sheet {
    position: fixed !important;
    left: 0; top: 0;
    width: 210mm !important; height: 297mm !important; max-width: none !important;
    border: 0 !important; border-radius: 0 !important; box-shadow: none !important;
    -webkit-print-color-adjust: exact; print-color-adjust: exact;
  }
}
`;
