/**
 * The school's calendars, read once per request for everything on a staff
 * page that counts school days (the school calendar flow, step 4): today's
 * registers and the bell's window (./waiting.ts), the register's day labels,
 * marks deadlines and the days ahead in "What's happening in school". Row
 * security lets the school's staff read the calendar (migration
 * 20261030140000). A failed read throws (readData), so a holiday is never
 * counted as a school day because the read went wrong.
 */

import { cache } from "react";
import { readSchoolCalendars } from "@/lib/calendar/read";
import { createClient } from "@/lib/supabase/server";

export const schoolCalendars = cache(async (schoolId: string) => readSchoolCalendars(await createClient(), schoolId));
