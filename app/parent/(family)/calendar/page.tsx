import FamilyCalendar from "../../FamilyCalendar";

/**
 * The School calendar, for a parent (the school calendar flow, step 5). A
 * thin server shell, for the reason app/parent/page.tsx gives: every fact
 * about the family arrives in the browser, through GET /api/parent/calendar.
 * Behind the family gate, so a parent who hasn't said yes yet is sent to the
 * question first.
 */
export default function CalendarPage() {
  return <FamilyCalendar />;
}
