import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import ParentMenu from "./ParentMenu";
import { PARENT_COPY } from "./copy";
import { PAGE_GUTTER } from "@/lib/page-frame";

/**
 * The parent surface's own chrome.
 *
 * The staff layout and AppHeader are deliberately NOT reused: both assume a
 * school membership the parent does not have, and AppHeader renders staff
 * navigation — Students, Tasks — into a school a parent has no policy to read.
 * What a parent needs at the top of the screen is the wordmark and a way out.
 *
 * Not indexed: this is one family's register behind a session.
 *
 * The auth re-check is belt and braces, the same as the staff layout. It is the
 * only Supabase call anywhere under app/parent/ and it reads the SESSION, never
 * a domain table — every fact about a family arrives through /api/parent/*.
 * `parent-view.test.ts` holds that boundary.
 */
export const metadata = {
  title: "Rahat",
  robots: { index: false, follow: false },
};

export default async function ParentLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/sign-in");

  return (
    <>
      <header className="sticky top-0 z-50 bg-bg/95 backdrop-blur-sm border-b border-border">
        {/* Edge to edge, on the same gutters as the pages beneath it, so the
            wordmark and a page's first heading share one left edge. */}
        <div className={`${PAGE_GUTTER} h-16 flex items-center justify-between gap-4`}>
          <span className="font-wordmark font-semibold text-[22px] md:text-[24px] text-text leading-none tracking-tight">
            {PARENT_COPY.wordmark}
          </span>
          {/* The same menu as the staff header: My details, the staff side for
              someone who is both, and the sign-out choice (#61). A parent's
              name is the school's record, which the parent side does not
              read, so the menu shows the address they sign in with. */}
          <ParentMenu name={user.email || PARENT_COPY.menuName} />
        </div>
      </header>
      <main id="main">{children}</main>
    </>
  );
}
