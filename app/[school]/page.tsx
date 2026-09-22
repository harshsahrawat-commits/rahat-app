import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import { currentSchoolId } from "@/lib/supabase/access";
import OnboardingTour from "@/components/app/OnboardingTour";
import { isAdminRole } from "@/lib/roles";

export default async function DashboardPage({
  params,
}: {
  params: Promise<{ school: string }>;
}) {
  const { school } = await params;
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Layout already redirects to /sign-in when there's no user; the guard here
  // is so TS narrows `user` for the queries below.
  if (!user) return null;

  const schoolId = await currentSchoolId();
  if (!schoolId) return null;

  const [classesResult, staffResult] = await Promise.all([
    supabase
      .from("classes")
      .select("id, name, section, subject, academic_year")
      .eq("school_id", schoolId)
      .is("archived_at", null)
      .order("created_at", { ascending: false }),
    supabase
      .from("staff")
      .select("onboarded_at, role")
      .eq("user_id", user.id)
      .maybeSingle(),
  ]);

  // Throw on a real read error (→ couldn't-load boundary) instead of treating
  // a failed classes query as "no classes" and showing the welcome/empty UI.
  const classes = readData(classesResult);
  const staff = readData(staffResult);

  const hasClasses = !!classes && classes.length > 0;

  // First-time tour fires only when the staff member has never been onboarded
  // AND has no classes yet. The `&& !hasClasses` guard protects any pre-tour
  // signups that already have data: they skip straight to the dashboard.
  // The admin has their own start in School set-up, so the teachers' tour is
  // not shown to them; they still see the class list like a principal does.
  if (!isAdminRole(staff?.role) && !staff?.onboarded_at && !hasClasses) {
    return <OnboardingTour />;
  }

  return (
    <section className="px-6 md:px-10 py-16 md:py-24">
      <div className="max-w-[960px] mx-auto">
        {hasClasses ? (
          <ClassList classes={classes!} school={school} />
        ) : (
          <EmptyState school={school} />
        )}
      </div>
    </section>
  );
}

function EmptyState({ school }: { school: string }) {
  return (
    <div className="max-w-[640px]">
      <h1 className="font-heading font-semibold text-text text-[36px] md:text-[44px] leading-[1.15] tracking-tight">
        Welcome to Rahat.
      </h1>
      <p className="mt-6 text-muted text-[18px] md:text-[20px] leading-[1.55]">
        Let&rsquo;s set up your first class. You&rsquo;ll only do this once for
        the year. We&rsquo;ll keep your roster, marks, and attendance organised
        after that.
      </p>

      <div className="mt-10">
        <Link
          href={`/${school}/classes/new`}
          className="inline-flex items-center justify-center bg-primary text-white font-medium rounded-md transition-colors duration-150 hover:bg-primary-hover min-h-[44px] px-6 py-3 text-[16px]"
        >
          Add your first class
        </Link>
      </div>
    </div>
  );
}

function ClassList({
  classes,
  school,
}: {
  classes: Array<{
    id: string;
    name: string;
    section: string | null;
    subject: string;
    academic_year: string;
  }>;
  school: string;
}) {
  return (
    <div>
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <h1 className="font-heading font-semibold text-text text-[32px] md:text-[40px] leading-[1.15] tracking-tight">
            Your classes
          </h1>
          <p className="mt-3 text-muted text-[17px] md:text-[18px]">
            {classes.length} {classes.length === 1 ? "class" : "classes"} this year.
          </p>
        </div>
        <Link
          href={`/${school}/classes/new`}
          className="inline-flex items-center justify-center bg-primary text-white font-medium rounded-md transition-colors duration-150 hover:bg-primary-hover min-h-[44px] px-5 py-3 text-[15px]"
        >
          Add a class
        </Link>
      </div>

      <ul className="mt-10 grid grid-cols-1 md:grid-cols-2 gap-4">
        {classes.map((c) => (
          <li key={c.id}>
            <Link
              href={`/${school}/classes/${c.id}`}
              className="block bg-surface border border-border rounded-md px-5 py-4 hover:border-muted/50 transition-colors group"
            >
              <p className="font-heading font-semibold text-text text-[18px] md:text-[20px] group-hover:underline underline-offset-4 decoration-muted">
                {c.name}
              </p>
              <p className="mt-1 text-muted text-[14px]">
                {c.subject} &middot; {c.academic_year}
              </p>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
