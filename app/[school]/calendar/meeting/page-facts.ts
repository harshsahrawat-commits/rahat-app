/**
 * What both meeting pages hand the form (./MeetingForm.tsx): who may be
 * invited (../meeting-reads.ts), today, the current session's last day (a
 * weekly one's last day to begin with), and the days ahead when the whole
 * school is closed, with their reasons, so the form can say that a day of
 * the meeting falls on one. The closed days run from the earliest first day
 * the form allows to as far as a weekly one can run.
 */

import { todayInIndia } from "@/lib/attendance/register";
import { addDays, schoolDayIn } from "@/lib/calendar/days";
import { closedWhy } from "@/lib/calendar/words";
import { MEETING_LIMITS } from "@/lib/my-calendar/meeting-form";
import type { StaffActor } from "@/lib/school/staff-actor";
import { schoolCalendars } from "../../calendar-reads";
import { readMeetingFormFacts, type MeetingFormFacts } from "../meeting-reads";
import type { ClosedDay } from "./MeetingForm";

export type MeetingPageFacts = MeetingFormFacts & { today: string; sessionEnd: string | null; closed: ClosedDay[] };

export async function readMeetingPageFacts(actor: StaffActor, from: string | null = null): Promise<MeetingPageFacts> {
  const today = todayInIndia();
  const [form, calendars] = await Promise.all([readMeetingFormFacts(actor), schoolCalendars(actor.schoolId)]);
  const start = from && from < today ? from : today;
  const end = addDays(today, MEETING_LIMITS.untilDays * 2);
  const closed: ClosedDay[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) {
    const why = closedWhy(schoolDayIn(calendars, d, null));
    if (why) closed.push({ day: d, why });
  }
  const session = calendars.find((c) => c.startsOn <= today && today <= c.endsOn);
  return { ...form, today, sessionEnd: session?.endsOn ?? null, closed };
}
