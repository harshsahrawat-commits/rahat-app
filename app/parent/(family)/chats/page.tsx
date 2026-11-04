import { CHATS_WORDS } from "@/lib/agent/bar-words";
import FamilyChats from "../../FamilyChats";

export const metadata = { title: `${CHATS_WORDS.title} — Rahat` };

/**
 * Your chats for a parent (the Rahat bar, pull request 7): their own chats
 * with Rahat of the last 30 days, at each school of their children's. A thin
 * server shell, for the reason app/parent/page.tsx gives: every fact about
 * the family arrives in the browser, through the parent endpoints. Behind
 * the family gate, so a parent who hasn't said yes yet is sent to the
 * question first.
 */
export default function ChatsPage() {
  return <FamilyChats />;
}
