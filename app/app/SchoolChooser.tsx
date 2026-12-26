import Link from "next/link";
import { NotFoundHeader } from "@/components/app/NotFoundView";
import { yourBusPath } from "@/lib/redirects";
import { isBusKind } from "@/lib/school/bus-kinds";
import type { MySchool } from "@/lib/supabase/access";

/**
 * What /app shows a person on the staff of more than one school when nothing
 * says which one they meant (#312): each school by name, leading to its home
 * (the set-up area where they are its admin, their own bus where they are its
 * driver or marshal). Shaped like the not-found view,
 * with the bare wordmark header, because there is no school yet to hang the
 * app header on.
 */
export default function SchoolChooser({ schools }: { schools: readonly MySchool[] }) {
  return (
    <>
      <NotFoundHeader />
      <main id="main">
        <section className="px-6 md:px-10 py-16 md:py-24">
          <div className="max-w-[560px] mx-auto">
            <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.2] tracking-tight text-center">
              Which school?
            </h1>
            <p className="mt-3 text-muted text-[18px] leading-[1.55] text-center">
              You work at more than one school in Rahat. Choose the one you want to open.
            </p>
            <ul className="mt-8 flex flex-col gap-3">
              {schools.map((s) => (
                <li key={s.id}>
                  <Link
                    href={isBusKind(s.role) ? yourBusPath(s.slug) : s.role === "admin" ? `/${s.slug}/admin` : `/${s.slug}`}
                    className="flex items-center justify-center min-h-[44px] px-6 py-3 rounded-md border border-edge bg-surface text-text text-[18px] font-medium transition-colors duration-150 hover:border-primary"
                  >
                    {s.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </main>
    </>
  );
}
