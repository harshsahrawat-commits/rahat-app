import { createMockSupabase, type CallRecord } from "./supabase-mock";

/**
 * A school where a member of staff is also a parent (#934), shared by the
 * tests of every staff-side read that must leave the person's own family's
 * questions on their parent side: Waiting for you, the bell and late work
 * (app/[school]/requests-reads.test.ts), the Rahat bar's real reads
 * (lib/agent/tools/requests-real-reads.test.ts) and the replies Rahat
 * prepares (lib/agent/prepare-deps.test.ts).
 *
 * Mrs Iyer (office clerk) is Aarav's mother. Her family asked the office about
 * Aarav's bus pass, which nobody there is handling, and about Aarav's book
 * list, which the office has answered; Riya's family asked the office about
 * Riya's bus pass, which nobody is handling. late_work_i_see() finds both bus
 * passes late, as it leaves out only a member of staff's own question, never
 * their family's. Which rows she may read, and that the database reads her as
 * her family's questions' asker, is proven in the tenant-isolation suite.
 *
 * Ms Rao (teacher; the only Class teacher of 3-A) is Kabir's mother, and
 * takes 3-A's attendance register; Mrs Iyer takes none. Kabir's family's
 * reason for his absence went to the office, so both read it: Ms Rao as its
 * asker, Mrs Iyer as the office (kabirsReasonSchool, for the conversation's
 * attendance register offer, app/[school]/messages/[requestId]/register-note.test.ts).
 */

export const SCHOOL = "s1";
export const IYER = "staff-iyer";
export const AARAV = "child-aarav";
export const RIYA = "child-riya";
export const OFFICE = "dept-office";

/** A `requests` row as the database returns it, a family's open question unless `over` says otherwise. */
export const requestRow = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  school_id: SCHOOL,
  kind: "question",
  title: `Request ${id}`,
  state: "open",
  asker_kind: "family",
  asker_name: "A parent",
  asker_staff_id: null,
  asker_student_id: null,
  about_pay: false,
  about_student_id: null,
  about_section_id: null,
  about_on: null,
  closes_by: null,
  needed_by: null,
  sent_at: "2026-11-09T04:00:00Z",
  sent_on: "2026-11-09",
  last_message_at: "2026-11-09T04:00:00Z",
  last_message_side: "asker",
  expires_on: "2026-11-16",
  closed_at: null,
  closed_side: null,
  closed_by: null,
  decline_reason: null,
  decline_words: null,
  ...over,
});

/** A `request_recipients` row: the question went to the office, or to one member of staff by name. */
export const recipientRow = (requestId: string, to: { staffId: string; name: string } | "office" = "office") => ({
  request_id: requestId,
  kind: to === "office" ? "office" : "staff",
  staff_id: to === "office" ? null : to.staffId,
  student_id: null,
  name: to === "office" ? "The office" : to.name,
  label: null,
  department_id: to === "office" ? OFFICE : null,
  claimed_by: null,
  handed_at: null,
  accepted_at: null,
  accepted_by: null,
  first_reply_at: null,
  reached_at: "2026-11-09T04:00:00Z",
});

/** A row of late_work_i_see(): a question the person holds, late by two school days. */
export const lateRow = (requestId: string, title: string, asker: string) => ({
  request_id: requestId,
  reached_as: "holder",
  reached_at: "2026-11-09T04:00:00Z",
  kind: "question",
  title,
  asker_kind: "family",
  asker_name: asker,
  holder_staff_id: null,
  holder_name: null,
  department_name: "The office",
  needed_by: null,
  late_from: "2026-11-10",
  school_days_late: 2,
  opens: true,
});

/** The value a read filtered on `column`, if it was. */
const filteredOn = (chain: CallRecord[], column: string) => chain.find((c) => c.method === "eq" && c.args[0] === column)?.args[1];

export const IYER_REQUESTS = [
  requestRow("r-own", { asker_name: "Lata Iyer", asker_student_id: AARAV, title: "Aarav's bus pass" }),
  requestRow("r-answered", { asker_name: "Lata Iyer", asker_student_id: AARAV, title: "Aarav's book list", last_message_side: "recipient", last_message_at: "2026-11-10T04:00:00Z" }),
  requestRow("r-riya", { asker_name: "Sanjay Shah", asker_student_id: RIYA, title: "Riya's bus pass" }),
];

/** What late_work_i_see() finds for Mrs Iyer: both bus passes, held by the office. */
export const IYER_LATE = [lateRow("r-own", "Aarav's bus pass", "Lata Iyer"), lateRow("r-riya", "Riya's bus pass", "Sanjay Shah")];

/**
 * Mrs Iyer's school, signed in as her: `children` are the children the
 * database says are hers, Aarav unless the test makes her a clerk who is
 * no parent here, `offRecord` for one whose record was taken back (#1593);
 * `late` is what late_work_i_see() finds; `closed` are the
 * closed conversations the person reads, each with whom it went to.
 */
export function iyerSchool(
  children: readonly (string | { offRecord: string })[] = [AARAV],
  late: readonly unknown[] = IYER_LATE,
  closed: readonly { request: ReturnType<typeof requestRow>; to: Parameters<typeof recipientRow>[1] }[] = [],
  /** Open conversations sent to the office beside IYER_REQUESTS, each already taken by a clerk. */
  taken: readonly ReturnType<typeof requestRow>[] = [],
) {
  const open = [...IYER_REQUESTS, ...taken];
  const toOf = (id: string) => closed.find((c) => c.request.id === id)?.to;
  return createMockSupabase({
    user: { id: "u-iyer" },
    responses: {
      "rpc.my_own_children": { data: children.map((c) => (typeof c === "string" ? { student_id: c, on_parent_side: true } : { student_id: c.offRecord, on_parent_side: false })) },
      "staff.select": { data: { id: IYER } },
      "requests.select": (chain) => {
        const id = filteredOn(chain, "id");
        if (id !== undefined) return { data: [...open, ...closed.map((c) => c.request)].find((r) => r.id === id) ?? null };
        return { data: filteredOn(chain, "state") === "open" ? open : closed.map((c) => c.request) };
      },
      "request_recipients.select": (chain) => {
        const id = filteredOn(chain, "request_id");
        if (id !== undefined) return { data: recipientRow(id as string, toOf(id as string)) };
        return { data: [...open.map((r) => ({ ...recipientRow(r.id), claimed_by: taken.includes(r) ? "staff-a-clerk" : null })), ...closed.map((c) => recipientRow(c.request.id, c.to))] };
      },
      "request_messages.select": { data: [] },
      "students.select": { data: [{ id: AARAV, full_name: "Aarav Iyer" }, { id: RIYA, full_name: "Riya Shah" }] },
      "department_members.select": {
        data: [{ department_id: OFFICE, valid_to: null, is_head: false, head_from: null, head_to: null, departments: { name: "Office", built_in_key: "office", sort_order: 1, is_on: true }, staff: { joined_on: null, left_on: null } }],
      },
      "rpc.late_work_i_see": { data: late },
    },
  });
}

export const RAO = "staff-rao";
export const KABIR = "child-kabir";
export const SECTION_3A = "section-3a";
/** The day Kabir was away, and today in the tests that use it: 3-A's attendance register for it can still change. */
export const KABIR_AWAY_ON = "2026-11-10";

/** Kabir's family's reason, sent to the office: it tells, so it closed as it was sent. */
export const KABIRS_REASON = requestRow("r-kabir", {
  asker_name: "Meera Rao",
  asker_student_id: KABIR,
  about_student_id: KABIR,
  about_on: KABIR_AWAY_ON,
  title: "Kabir was away on 10 November",
  state: "done",
  closed_side: "asker",
  closed_at: "2026-11-10T03:00:00Z",
});

/**
 * Kabir's absence on 3-A's attendance register, signed in as `who`: the
 * database answers may_take_register() yes for Ms Rao, who takes 3-A's
 * attendance register that day, and no for Mrs Iyer (office clerk).
 */
export function kabirsReasonSchool(who: "rao" | "iyer") {
  return createMockSupabase({
    user: { id: who === "rao" ? "u-rao" : "u-iyer" },
    responses: {
      "attendance.select": { data: { section_id: SECTION_3A, status: "absent", notes: null } },
      "rpc.may_take_register": { data: who === "rao" },
    },
  });
}
