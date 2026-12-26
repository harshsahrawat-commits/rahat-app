/**
 * Reads "The office today" for the home page (lib/school/office-today.ts;
 * the office and Accounts plan, A1): for whoever is in the school's Office
 * department today while it is on, and null for everyone else. Everything is
 * read under the person's own sign-in, so the box counts only what their
 * Messages, Admissions and children's lists already show them:
 *   - the open messages, as Messages reads them (readRequests), of which the
 *     families' to the Office are listed, with the colleague handling each
 *     (their names read as Messages reads them);
 *   - for whoever may admit children, an admin in the Office included, the new
 *     applications, counted as "Waiting for you" counts them (./waiting.ts), and
 *     the certificates families asked for that are still to be made;
 *   - the places that begin in the next seven days, school-wide, of which a
 *     child's first place at the school is a child joining.
 * A failed read, the person's place in the office included, is said in the
 * box, never shown as nothing waiting or left out.
 */

import { addDays } from "@/lib/attendance/register";
import { readCertificateRequests } from "@/lib/documents/certificate-request-reads";
import { officeActsOn } from "@/lib/documents/certificate-requests";
import { can } from "@/lib/permissions/check";
import { idBatches, readRequests, staffMe, type RequestSummary } from "@/lib/requests/read";
import { sectionLabel } from "@/lib/school/labels";
import { familiesWritingToOffice, JOINING_DAYS, joiningPlaces, messagesShown, officeMessages, type OfficeToday } from "@/lib/school/office-today";
import { ownCodes, type StaffActor } from "@/lib/school/staff-actor";
import { OFFICE_KEY } from "@/lib/school/departments";
import { inSlices } from "@/lib/school/new-in-my-classes";
import { readCount, readData } from "@/lib/supabase/read-guard";

export type OfficeTodayTile = OfficeToday | { failed: true };

/** The box for someone in the Office today, or null for anyone else. */
export async function readOfficeToday(actor: StaffActor, today: string): Promise<OfficeTodayTile | null> {
  const { supabase, schoolId } = actor;
  let officeId: string | null;
  try {
    // The person's place in the Office department today, while it is on and they work at the school.
    const rows =
      readData(
        await supabase
          .from("department_members")
          .select("department_id, departments!inner(built_in_key, is_on), staff(joined_on, left_on)")
          .eq("school_id", schoolId)
          .eq("staff_id", actor.staffId)
          .eq("departments.built_in_key", OFFICE_KEY)
          .lte("valid_from", today)
          .or(`valid_to.is.null,valid_to.gte.${today}`),
      ) ?? [];
    const place = rows.find(
      (r) =>
        r.departments?.is_on === true &&
        (r.staff?.joined_on == null || r.staff.joined_on <= today) &&
        (r.staff?.left_on == null || r.staff.left_on >= today),
    );
    officeId = place?.department_id ?? null;
  } catch (error) {
    // Said in the box, never left out as if the person were not in the office.
    console.error("[office today] couldn't read the person's place in the office:", error);
    return { failed: true };
  }
  if (!officeId) return null;

  try {
    // What waits for the office, not what the person is asked to do ("Waiting for you", ownCodes()): an admin in it
    // reads what the clerk beside them reads (#1867).
    const admits = can(actor, "pupils.admit");
    const [requests, applications, certificates, joining, own] = await Promise.all([
      staffMe(supabase, actor.staffId).then((me) => readRequests(supabase, [schoolId], me, { openOnly: true })),
      admits
        ? supabase
            .from("admission_applications")
            .select("id", { count: "exact", head: true })
            .eq("school_id", schoolId)
            .eq("status", "submitted")
            .is("entry_scheme_id", null)
            .then(readCount)
        : Promise.resolve(null),
      admits ? readCertificateRequests(actor).then((asked) => asked.filter(officeActsOn)) : Promise.resolve([]),
      readJoining(actor, today),
      ownCodes(actor),
    ]);
    // Only the messages the box lists are looked at for who is handling them; the rest are "and 4 more messages".
    const { shown, more } = messagesShown(familiesWritingToOffice(requests, officeId));
    return { messages: officeMessages(shown, actor.staffId, await readHandlerNames(actor, shown)), moreMessages: more, applications, certificates, everyCertificate: !can({ codes: own }, "pupils.admit"), joining };
  } catch (error) {
    // Said in the box, never shown as nothing waiting (the home page still opens).
    console.error("[office today] couldn't read what is waiting for the office:", error);
    return { failed: true };
  }
}

/**
 * The names of the colleagues handling these messages, by staff id, read as
 * Messages reads them (every member of staff reads the school's staff by
 * name). A name that cannot be read is left out, and the box says "A
 * colleague". A failed read throws, to the box's own "couldn't read".
 */
export async function readHandlerNames({ supabase, schoolId, staffId }: StaffActor, list: readonly RequestSummary[]): Promise<Map<string, string>> {
  const ids = [...new Set(list.map((r) => r.recipient!.claimedBy).filter((id): id is string => id !== null && id !== staffId))];
  const pieces = await Promise.all(
    idBatches(ids).map(async (batch) => readData(await supabase.from("staff").select("id, full_name").eq("school_id", schoolId).in("id", batch)) ?? []),
  );
  return new Map(pieces.flat().filter((s) => s.full_name && s.full_name.trim()).map((s) => [s.id, s.full_name!.trim()]));
}

/** How many places one read takes: PostgREST's own cap, so a longer list is read page by page. */
const PAGE = 1000;

/**
 * The children whose first place at the school begins in the next seven days,
 * school-wide. Every place starting then is read, page by page, whether or not
 * a later move or promotion already ends it, so a child whose later place is
 * recorded already is still found; a place entered in error is left out. In
 * the week before a session the promotions start then too, so the list can be
 * long: it is paged, and the admissions are read 100 at a time.
 */
export async function readJoining({ supabase, schoolId }: StaffActor, today: string): Promise<OfficeToday["joining"]> {
  const places: { student_id: string; admission_id: string; section_id: string; valid_from: string }[] = [];
  for (let from = 0; ; from += PAGE) {
    const page =
      readData(
        await supabase
          .from("enrollments")
          .select("id, student_id, admission_id, section_id, valid_from")
          .eq("school_id", schoolId)
          .gt("valid_from", today)
          .lte("valid_from", addDays(today, JOINING_DAYS))
          .neq("status", "entered_in_error")
          .order("id")
          .range(from, from + PAGE - 1),
      ) ?? [];
    places.push(...page);
    if (page.length < PAGE) break;
  }
  if (places.length === 0) return [];
  // Every place of those admissions, also read page by page: in the week before a
  // session, 100 admissions of children who have been here since Nursery hold more
  // than PostgREST's 1,000 rows, and a cut-off list would make an old child's
  // promotion look like their first place, or lose a new child's only place.
  const admissionPlaces = await inSlices([...new Set(places.map((p) => p.admission_id))], async (slice) => {
    const rows: { admission_id: string; section_id: string; valid_from: string; status: string }[] = [];
    for (let from = 0; ; from += PAGE) {
      const page =
        readData(
          await supabase
            .from("enrollments")
            .select("admission_id, section_id, valid_from, status")
            .eq("school_id", schoolId)
            .neq("status", "entered_in_error")
            .in("admission_id", slice)
            .order("id")
            .range(from, from + PAGE - 1),
        ) ?? [];
      rows.push(...page);
      if (page.length < PAGE) break;
    }
    return rows;
  });
  const joining = joiningPlaces(places, admissionPlaces, today);
  if (joining.length === 0) return [];
  const [students, sections] = await Promise.all([
    inSlices([...new Set(joining.map((p) => p.student_id))], async (slice) =>
      readData(await supabase.from("students").select("id, full_name").eq("school_id", schoolId).in("id", slice).is("archived_at", null)) ?? [],
    ),
    inSlices([...new Set(joining.map((p) => p.section_id))], async (slice) =>
      readData(await supabase.from("sections").select("id, name, class_levels(name, short_name)").eq("school_id", schoolId).in("id", slice)) ?? [],
    ),
  ]);
  const names = new Map(students.map((s) => [s.id, s.full_name]));
  const labels = new Map(
    sections.flatMap((s) => (s.class_levels ? [[s.id, sectionLabel({ name: s.class_levels.name, shortName: s.class_levels.short_name }, s.name)] as const] : [])),
  );
  return joining.flatMap((p) => {
    const name = names.get(p.student_id);
    const label = labels.get(p.section_id);
    // A record taken back as an error is archived: that child is not joining. A Section
    // that cannot be named is not guessed at: the child is left out rather than "joins  on".
    return name && label ? [{ studentId: p.student_id, name, sectionLabel: label, firstDay: p.valid_from }] : [];
  });
}
