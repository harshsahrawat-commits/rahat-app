import Link from "next/link";
import { currentAcademicYear } from "@/lib/dates";
import NewClassForm from "./NewClassForm";

export const metadata = {
  title: "New class — Rahat",
};

export default async function NewClassPage({
  params,
}: {
  params: Promise<{ school: string }>;
}) {
  const { school } = await params;
  return (
    <section className="px-6 md:px-10 py-12 md:py-20">
      <div className="max-w-[560px] mx-auto">
        <Link
          href={`/${school}`}
          className="text-muted hover:text-text underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-muted text-[14px] inline-flex items-center gap-1 transition-colors duration-150"
        >
          ← Back
        </Link>

        <h1 className="mt-6 font-heading font-semibold text-text text-[32px] md:text-[40px] leading-[1.15] tracking-tight">
          New class.
        </h1>
        <p className="mt-4 text-muted text-[17px] md:text-[18px] leading-[1.55]">
          Add a class once and you&rsquo;re set for the year. You can edit
          everything later.
        </p>

        <div className="mt-10">
          <NewClassForm defaultAcademicYear={currentAcademicYear()} />
        </div>
      </div>
    </section>
  );
}
