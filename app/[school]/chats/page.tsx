import type { Metadata } from "next";
import YourChats from "@/components/app/YourChats";
import { CHATS_WORDS } from "@/lib/agent/bar-words";

export const metadata: Metadata = { title: `${CHATS_WORDS.title} — Rahat` };

/**
 * Your chats for a member of staff (the Rahat bar, pull request 7; the
 * owner's answer 8, 4 November 2026), from the row at the foot of the side
 * menu and from "Your chats" in the panel beside a page. Their own chats
 * with Rahat at this school of the last 30 days, laid out like Claude's
 * (components/app/YourChats.tsx).
 *
 * A shell: the layout has already refused whoever is not on this school's
 * staff, and everything on the page is read in the browser through the
 * bar's endpoints under the person's own sign-in (GET /api/rahat/chats and
 * /api/rahat/chat), as on the parent side.
 */
export default async function ChatsPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  return <YourChats where={{ side: "staff", school }} />;
}
