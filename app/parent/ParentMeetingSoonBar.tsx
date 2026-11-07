"use client";

/**
 * The bar ten minutes before a meeting or class a child is invited to, on
 * every parent page (the My calendar plan, pull request 5: "for staff and,
 * new on their side, for parents"). It draws the shared bar
 * (components/app/MeetingSoonBar.tsx) from today's meetings that come with
 * the family's lists (GET /api/parent/waiting, read once as each page opens
 * in ./ParentLists.tsx), so it adds no read of its own. A failed or pending
 * read draws nothing here; the page says so where the lists are shown.
 */

import MeetingSoonBar from "@/components/app/MeetingSoonBar";
import { useParentLists } from "./ParentLists";

export default function ParentMeetingSoonBar() {
  const { lists } = useParentLists();
  if (!lists?.ok) return null;
  return <MeetingSoonBar slots={lists.value.meetingsToday.slots} readAt={lists.value.meetingsToday.readAt} />;
}
