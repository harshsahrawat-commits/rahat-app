import type { Metadata } from "next";
import { redirect } from "next/navigation";
import AppHeader from "@/components/app/AppHeader";
import NotFoundView, { NotFoundHeader } from "@/components/app/NotFoundView";
import { formatIndianMobile } from "@/lib/contact";
import { createClient } from "@/lib/supabase/server";
import { schoolBySlug, staffRoleIn } from "@/lib/supabase/access";
import { isAdminRole, roleSatisfies } from "@/lib/roles";

// The tab title follows what the layout shows. schoolBySlug() is cached per
// request, so this shares the layout's one query. A page beneath may still set
// its own title.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ school: string }>;
}): Promise<Metadata> {
  const { school } = await params;
  const found = await schoolBySlug(school);
  return {
    title: found ? "Rahat" : "Page not found — Rahat",
    robots: { index: false, follow: false },
  };
}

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

  // `!user` only. This used to refuse an account with no email as well, which
  // sent it to /sign-in, from where the middleware sends a signed-in person
  // straight back: a loop. Staff sign in by email today, but an account made
  // from a phone number has none, and having no email is not a reason to be
  // signed out. Whether this person belongs to this school is decided below.
  if (!user) {
    redirect("/sign-in");
  }

  // The [school] in the address must be one this person belongs to. `schools`
  // RLS is is_member(id), so a slug that is another school's, mistyped, or not a
  // school at all (`/login`) comes back null, and all three get the same
  // not-found view on purpose: a wrong school in the address shows nothing, and
  // the answer never reveals whether some other school exists.
  //
  // The not-found view is RETURNED here, never raised with notFound(). A
  // notFound() thrown from a layout with no Suspense above it escapes the server
  // render, and Next answers with a bare `<html id="__next_error__">` shell that
  // carries no stylesheet: the page paints as unstyled HTML (vercel/next.js
  // #62228, open since 14.1; #98954 on 15.5; #98295 on 16, so upgrading does not
  // help). A not-found.tsx cannot rescue it either: a boundary never catches its
  // own segment's layout. The cost is an HTTP 200 on a page that is noindex.
  //
  // This is NOT what keeps data safe. Next builds the page beneath a layout
  // whether or not the layout renders `children`, so that page still runs. Every
  // page scopes its reads by the signed-in person's own school, and RLS enforces
  // it; what goes unshown here is the person's own data, never another school's.
  const found = await schoolBySlug(school);
  if (!found) {
    return (
      <>
        <NotFoundHeader />
        <main id="main">
          <NotFoundView actionLabel="Go to your Rahat home" />
        </main>
      </>
    );
  }

  // One read of this person's account kind in THIS school (the one in the
  // address), after the membership check above. The Tasks link (the
  // exceptions queue) is the clerk's desk: office and principal see it, and so
  // does the admin (lib/roles.ts); the page itself 404s for everyone else. The
  // admin also gets the link to the school's set-up area.
  const role = await staffRoleIn(found.id);
  const showTasks = role ? roleSatisfies(role, ["principal", "office"]) : false;
  const isAdmin = isAdminRole(role);

  return (
    <>
      <AppHeader
        email={user.email || (user.phone ? formatIndianMobile(user.phone) : "")}
        school={school}
        showTasks={showTasks}
        isAdmin={isAdmin}
      />
      <main id="main">{children}</main>
    </>
  );
}
