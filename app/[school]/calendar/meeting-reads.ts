/**
 * The reads behind meetings and classes on the staff side (the My calendar
 * plan, pull request 3; migration 20261107150000), under the person's own
 * sign-in, so the database answers only what is theirs:
 *   - their meetings, set up or invited to (staff_meetings()), for My
 *     calendar and for "For your information", read once per request;
 *   - for the form, the groups they may invite (meeting_audiences()),
 *     whether they may find one child's parents (as "Write a notice" does,
 *     ../notices/read.ts), and the colleagues they may invite by name: the
 *     school's staff today who sign in to Rahat, themselves left out;
 *   - for the Change form, which of the meeting's invitations can still be
 *     made today (meeting_reach(), asked of each by itself only when the
 *     whole list is refused), so one that cannot is left out and said.
 * A failed read throws (readData), so a page reaches "Couldn't load this"
 * rather than drawing nothing.
 */

import { cache } from "react";
import { todayInIndia } from "@/lib/attendance/register";
import { meetingFromRow, type MeetingSeries } from "@/lib/my-calendar/meetings";
import { inviteParts, invitesStanding, isMeetingAudience, type KeptInvite, type MeetingAudience } from "@/lib/my-calendar/meeting-form";
import { can } from "@/lib/permissions/check";
import type { StaffActor } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";

/** The person's meetings and classes at the school, from the past year on. */
export const readStaffMeetings = cache(async (actor: StaffActor): Promise<MeetingSeries[]> => {
  const rows = readData(await actor.supabase.rpc("staff_meetings", { s: actor.schoolId })) ?? [];
  return rows.map(meetingFromRow);
});

/** A group the form offers, with its choices in the school's order. */
export type InviteGroup = { audience: MeetingAudience; options: { id: string; label: string }[] };

/** A colleague the form can invite by name. */
export type Colleague = { id: string; name: string };

export type MeetingFormFacts = {
  /** The groups, in meeting_audiences()'s order: families first, then staff. */
  groups: InviteGroup[];
  /** "One child's parents" is offered: the person may send notices to some parents. */
  findsChild: boolean;
  colleagues: Colleague[];
};

const ORDER: readonly MeetingAudience[] = ["school", "classes", "section", "group", "staff", "staff_classes", "staff_subject"];

/** What the New meeting or class form offers the person. */
export async function readMeetingFormFacts(actor: StaffActor): Promise<MeetingFormFacts> {
  const today = todayInIndia();
  const [audiencesRes, staffRes] = await Promise.all([
    actor.supabase.rpc("meeting_audiences", { s: actor.schoolId }),
    actor.supabase
      .from("staff")
      .select("id, full_name, joined_on, left_on")
      .eq("school_id", actor.schoolId)
      .not("user_id", "is", null)
      .neq("id", actor.staffId)
      .order("full_name"),
  ]);
  const rows = readData(audiencesRes) ?? [];
  const groups: InviteGroup[] = [];
  for (const audience of ORDER) {
    const mine = rows.filter((r) => r.audience === audience && isMeetingAudience(r.audience));
    if (mine.length === 0) continue;
    const options = mine
      .filter((r) => r.target_id !== null)
      .sort((a, b) => a.sort_order - b.sort_order || a.label.localeCompare(b.label, "en", { numeric: true }))
      .map((r) => ({ id: r.target_id as string, label: r.label }));
    if (audience !== "school" && audience !== "staff" && options.length === 0) continue;
    groups.push({ audience, options });
  }
  const writesToParents = groups.some((g) => g.audience === "school" || g.audience === "classes" || g.audience === "section" || g.audience === "group");
  const colleagues = (readData(staffRes) ?? [])
    .filter((s) => (s.joined_on === null || s.joined_on <= today) && (s.left_on === null || s.left_on >= today))
    .map((s) => ({ id: s.id, name: s.full_name?.trim() || "A member of staff" }));
  return { groups, findsChild: writesToParents && can(actor, "notices.send"), colleagues };
}

/**
 * A meeting's invitations as its organiser can still make them today, for
 * the Change form, with the words of those they no longer can: a teaching
 * group that has closed, a Section no longer theirs, a colleague who has
 * left. change_meeting() checks every invitation again and refuses the whole
 * save over one out of reach, and the form draws no tile for what is no
 * longer offered, so without this the organiser could never save a change.
 *
 * The answer is the database's own (meeting_reach(), which makes
 * add_meeting()'s checks and adds nothing), never worked out from the tiles
 * the form is offered: one call for the whole list, which passes for nearly
 * every meeting, and one for each part only when that is refused. Only
 * "out of reach" marks a part as gone; any other failure throws.
 */
export async function readInvitesStanding(actor: StaffActor, invites: readonly KeptInvite[]): Promise<{ kept: KeptInvite[]; gone: string[] }> {
  if (invites.length === 0) return { kept: [], gone: [] };
  const ask = (list: { audience: string; targets: string[] }[]) => actor.supabase.rpc("meeting_reach", { p_school_id: actor.schoolId, p_invites: list });
  const refuses = (result: { error: { hint?: string | null } | null }) => result.error?.hint === "meeting_out_of_reach";

  const whole = await ask(invites.map((i) => ({ audience: i.audience, targets: i.targets })));
  if (!refuses(whole)) {
    readData(whole);
    return { kept: invites.map((i) => ({ ...i, targets: [...i.targets] })), gone: [] };
  }
  const answers = await Promise.all(inviteParts(invites).map((p) => ask([{ audience: p.audience, targets: p.targets }])));
  return invitesStanding(
    invites,
    answers.map((answer) => {
      if (refuses(answer)) return true;
      readData(answer);
      return false;
    }),
  );
}
