/**
 * "Request change" on Part A of a staff member's page (the memory page plan,
 * task P6; Harsh's decision 4 of 14 December 2026: she "can ... request
 * changes in part A"). Part A is the school's records, which only the admin
 * changes in School set-up, so the button opens New message to the school's
 * admin (?page=<staff id>), as something to do, titled by whose page it is:
 * "My page" from her own, "Meena Sharma's page" from a colleague's. It is the
 * same form as "Ask admin" under Your responsibilities (./ask-admin.ts in
 * lib/requests), and the admin's side of the conversation offers the same
 * School set-up pages. The admin is not offered it: they change the records
 * themselves.
 *
 * Pure: no Supabase, no React.
 */

import { isAdminRole } from "@/lib/roles";
import { isId } from "@/lib/requests/compose";

export const ASK_CHANGE_BUTTON = "Request change";

/** New message to the admin about the page of the member of staff `staffId`. */
export function askChangeHref(school: string, staffId: string): string {
  return `/${school}/messages/new?page=${staffId}`;
}

/** Whether a member of staff in this role is offered "Request change": everyone but the admin. */
export function offersAskChange(role: string): boolean {
  return !isAdminRole(role);
}

/** The staff id in the address's ?page=, or null when it is not one id. */
export function pageIdFrom(value: string | string[] | undefined): string | null {
  return typeof value === "string" && isId(value) ? value.toLowerCase() : null;
}

/** The words of the form, for her own page or a colleague's. */
export function askChangeWords(name: string, own: boolean) {
  return {
    /** The way back, above the heading: the page it came from. */
    back: own ? "Your page" : name,
    heading: own ? "Ask the admin to change your page" : `Ask the admin to change ${name}'s page`,
    intro: own
      ? "Say what is missing or wrong, for example \"I teach Science to 8-C too\" or \"I am no longer Exam in charge\". The admin changes it in School set-up, and your page shows it from then on."
      : `Say what is missing or wrong on ${name}'s page, for example "Teaches Science to 8-C too". The admin changes it in School set-up, and the page shows it from then on.`,
    title: own ? "My page" : `${name}'s page`,
  };
}
