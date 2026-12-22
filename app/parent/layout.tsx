import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import PageMatchesAddress from "@/components/app/PageMatchesAddress";
import { MENU_COOKIE, menuCollapsed } from "@/components/app/side-menu";
import { speechIsOn } from "@/lib/speech/sarvam";
import ParentAskRahat from "./ParentAskRahat";
import ParentMeetingSoonBar from "./ParentMeetingSoonBar";
import ParentSideMenu from "./ParentSideMenu";
import ParentListsProvider from "./ParentLists";
import { PARENT_COPY } from "./copy";

/**
 * The parent surface's own frame: the side menu down the left, the same menu
 * as the staff side's (the owner, 26 October 2026), with the parent's own
 * places in it (ParentSideMenu.tsx), and the page beside it.
 *
 * The staff layout and the staff side menu are deliberately NOT reused: both
 * assume a school membership the parent does not have, and the staff menu
 * leads to Students and the school's other places, which a parent has no
 * policy to read. Only the frame is shared (components/app/MenuFrame.tsx).
 *
 * The bell in the menu and the page beside it share one read of the
 * parent's "Waiting for you" and "For your information" (ParentLists.tsx),
 * made in the browser through /api/parent/waiting like every other fact.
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

  // Collapsed or not, as the person left it on this computer, on either side.
  const startCollapsed = menuCollapsed((await cookies()).get(MENU_COOKIE)?.value);

  // A parent's name is the school's record, which the parent side reads only
  // through /api/parent/children, so the menu starts with the address they
  // sign in with and shows the recorded name once that read answers (#446).
  // min-w-0 lets a wide page shrink beside the menu instead of pushing it away.
  return (
    <ParentListsProvider>
      <div className="flex min-h-dvh">
        <ParentSideMenu name={user.email || PARENT_COPY.menuName} startCollapsed={startCollapsed} />
        <main id="main" className="min-w-0 flex-1">
          {/* A meeting or class a child is invited to, from ten minutes
              before until it ends, with Join, kept at the top as the page
              scrolls (./ParentMeetingSoonBar.tsx). */}
          <div className="sticky top-0 z-20 print:hidden">
            <ParentMeetingSoonBar />
          </div>
          {/* The Ask Rahat box across the top of every parent page, at a
              school of the parent's own children (./ParentAskRahat.tsx). */}
          <ParentAskRahat voiceOn={speechIsOn()} />
          {children}
        </main>
        {/* A page left while it was loading is never drawn over the one gone
            back to (#1657). It draws nothing. */}
        <PageMatchesAddress />
      </div>
    </ParentListsProvider>
  );
}
