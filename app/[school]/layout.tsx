import { redirect } from "next/navigation";
import AppHeader from "@/components/app/AppHeader";
import { createClient } from "@/lib/supabase/server";
import { requireRole, requireSchoolId } from "@/lib/supabase/access";

export const metadata = {
  title: "Rahat",
  robots: { index: false, follow: false },
};

export default async function SchoolLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ school: string }>;
}) {
  const { school } = await params;

  // Middleware already enforces auth, but the layout double-checks so server
  // components downstream can safely assume a `user` value exists.
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || !user.email) {
    redirect("/sign-in");
  }

  // Resolve + authorize the [school] slug. requireSchoolId() renders 404 when
  // the user is not a member of this school (ADR 0007: a wrong school in the
  // path returns nothing, never another tenant's data). RLS is the real wall;
  // this turns a forged/typo slug into a clean not-found.
  await requireSchoolId(school);

  // The Tasks link (the exceptions queue) is the clerk's desk — office and
  // principal see it; the page itself 404s for everyone else.
  const showTasks = await requireRole(["principal", "office"]);

  return (
    <>
      <AppHeader email={user.email} school={school} showTasks={showTasks} />
      <main id="main">{children}</main>
    </>
  );
}
