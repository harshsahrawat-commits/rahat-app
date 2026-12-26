/**
 * Reading requests between people for the person signed in (capability 3;
 * migration 20261110150000): their conversations, those about one record
 * (a child, a register day; R6), one conversation's messages, and the
 * address book for a new one. Every read goes through the
 * caller's own client, so row-level security answers: a request is read by
 * its two sides only (requests_i_see()), a department's (the office's
 * included) by everyone in it today and by the school's admin (migration
 * 20261121180000), a family's by any confirmed parent of the child.
 *
 * WHICH SIDE the person is on is worked out here from the rows they can
 * read, as request_side_of_me() does in the database: the asker when they
 * asked (as a member of staff, by their staff id; as a family, by one of
 * their children), otherwise the recipient, the only other side row-level
 * security lets them see. A salary question the admin account asked before
 * it was handed on to them is the person before's, not theirs: they read it
 * as the admin, where Finance does (migration 20261223150000).
 *
 * A failed read throws (readData): a list that silently came back empty
 * would tell a person nobody wrote to them. The parent routes turn the throw
 * into a 502.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { todayInIndia } from "@/lib/attendance/register";
import { headshipOn } from "@/lib/school/departments";
import { readData } from "@/lib/supabase/read-guard";
import type { DeclineReason, RequestKind, RequestToKind } from "./compose";
import { coverTitleOn } from "./cover";

type Db = SupabaseClient<Database>;

export type RequestSide = "asker" | "recipient";
export type RequestState = "open" | "done" | "declined" | "expired" | "withdrawn";

/** Who the person is, for telling their side: their staff id at the school, or their children. */
export type Me = {
  staffId: string | null;
  childIds: ReadonlySet<string>;
  /** On the staff side: a parent whose pages list no child any more, so there is no parent side to read a question on (#1593). */
  noParentSide?: boolean;
  /** On the staff side: their children whose family pages their answer on the consent page keeps closed, so the parent side leaves out what they asked about them. */
  closedChildIds?: ReadonlySet<string>;
};

/** Who a request reaches now. */
export type RequestRecipient = {
  kind: RequestToKind;
  staffId: string | null;
  studentId: string | null;
  name: string;
  /** "Class teacher of 3-A", "English teacher", a department's named job ("Payslips"); null for the office and a family. */
  label: string | null;
  /** The department it reached, for the office (the Office department) and any other department; null otherwise. */
  departmentId: string | null;
  /** Who is handling a department's request (the office's included), by staff id: nobody yet when null. */
  claimedBy: string | null;
  /**
   * When the department's head or the school's admin handed it to whoever is handling it, while that hand-over
   * stands: until they write on it (migration 20261121211000). Null when they took it on themselves, or nobody has it.
   */
  handedAt: string | null;
  /** "I'll do it" pressed, on something to do. */
  accepted: boolean;
  /**
   * Who pressed it, by user id. On a request to the office or a department it
   * is whoever is handling it: their "I'll do it" goes when they stop
   * (migration 20261122050000, #948).
   */
  acceptedBy: string | null;
  firstReplyAt: string | null;
  /** When it reached them: later than the request's sending when Rahat moved it on. */
  reachedAt: string;
};

/** One conversation, as a list shows it. */
export type RequestSummary = {
  id: string;
  schoolId: string;
  kind: RequestKind;
  title: string;
  state: RequestState;
  side: RequestSide;
  /**
   * Its reader is a member of staff who can't read it on a parent side: they have none to open (#1593), or the family
   * pages of the child it asks about are closed to them. What their own family asked stays on their staff lists.
   */
  noParentSide?: boolean;
  askerKind: "staff" | "family";
  askerName: string;
  askerStaffId: string | null;
  askerStudentId: string | null;
  recipient: RequestRecipient | null;
  aboutStudentId: string | null;
  aboutSectionId: string | null;
  aboutOn: string | null;
  neededBy: string | null;
  /** "register": a cover request, closed by Rahat once that Section's register for that day is taken (R8). */
  closesBy: "register" | null;
  sentAt: string;
  sentOn: string;
  lastMessageAt: string;
  lastMessageSide: "asker" | "recipient";
  expiresOn: string;
  closedAt: string | null;
  closedSide: "asker" | "recipient" | "rahat" | null;
  /**
   * Who closed it, by their sign-in (requests.closed_by), so a side of more than one person can tell whose Done or
   * Take back it was: a Class teacher reading her own family's note as its asker pressed some of its asking side's
   * buttons and not others (#934). Null while open, and when Rahat closed it.
   */
  closedBy: string | null;
  declineReason: DeclineReason | null;
  declineWords: string | null;
  /**
   * Rahat's line when the admin account's hand-over closed it (line 'handed_on', migration 20261223150000), which
   * names who looks after the account now; null for every other close, seven quiet days included, so the news never
   * tells the other person "Nobody wrote for seven days" about a conversation that closed because of a hand-over.
   */
  handedOnLine: string | null;
};

/** One message in a conversation, Rahat's own lines included. */
export type RequestMessage = {
  id: string;
  side: "asker" | "recipient" | "rahat";
  authorName: string | null;
  /** The person's own message, by their sign-in, so a screen can say "You". */
  authorUserId: string | null;
  body: string;
  choice: string | null;
  drafted: boolean;
  /** Rahat's line: "moved", "expired" or "closed_by_record". */
  line: string | null;
  sentAt: string;
};

export type Conversation = { request: RequestSummary; messages: RequestMessage[] };

/** One person the address book offers, in its order; a department is offered as one. */
export type RequestPerson = {
  kind: RequestToKind;
  staffId: string | null;
  studentId: string | null;
  departmentId: string | null;
  name: string;
  label: string | null;
  via: string;
  sortOrder: number;
};

const REQUEST_COLUMNS =
  "id, school_id, kind, title, state, asker_kind, asker_name, asker_staff_id, asker_student_id, about_student_id, about_section_id, about_on, closes_by, needed_by, sent_at, sent_on, last_message_at, last_message_side, expires_on, closed_at, closed_side, closed_by, decline_reason, decline_words, about_pay";
const RECIPIENT_COLUMNS = "request_id, kind, staff_id, student_id, name, label, department_id, claimed_by, handed_at, accepted_at, accepted_by, first_reply_at, reached_at";

type RequestRow = Pick<
  Database["public"]["Tables"]["requests"]["Row"],
  | "id"
  | "school_id"
  | "kind"
  | "title"
  | "state"
  | "asker_kind"
  | "asker_name"
  | "asker_staff_id"
  | "asker_student_id"
  | "about_pay"
  | "about_student_id"
  | "about_section_id"
  | "about_on"
  | "closes_by"
  | "needed_by"
  | "sent_at"
  | "sent_on"
  | "last_message_at"
  | "last_message_side"
  | "expires_on"
  | "closed_at"
  | "closed_side"
  | "closed_by"
  | "decline_reason"
  | "decline_words"
>;
type RecipientRow = Pick<
  Database["public"]["Tables"]["request_recipients"]["Row"],
  | "request_id"
  | "kind"
  | "staff_id"
  | "student_id"
  | "name"
  | "label"
  | "department_id"
  | "claimed_by"
  | "handed_at"
  | "accepted_at"
  | "accepted_by"
  | "first_reply_at"
  | "reached_at"
>;

/**
 * The person's side of a request they can read: the asker when they asked, else the recipient. `heldSince` is when
 * the admin account was handed on to them (staff.held_since; null when it never was): a salary question the account
 * asked before then is the person before's, so they are not its asker (request_side_of_me(), 20261223150000).
 */
export function sideOf(
  row: Pick<RequestRow, "asker_kind" | "asker_staff_id" | "asker_student_id"> & Partial<Pick<RequestRow, "about_pay" | "sent_at">>,
  me: Me,
  heldSince: string | null = null,
): RequestSide {
  const theirsBefore = row.about_pay === true && heldSince !== null && row.sent_at !== undefined && Date.parse(row.sent_at) < Date.parse(heldSince);
  if (row.asker_kind === "staff" && row.asker_staff_id !== null && row.asker_staff_id === me.staffId && !theirsBefore) return "asker";
  if (row.asker_kind === "family" && row.asker_student_id !== null && me.childIds.has(row.asker_student_id)) return "asker";
  return "recipient";
}

/**
 * Who a member of staff is, for telling their side of a request: their staff
 * id, and the children they confirmed as a parent (my_own_children(),
 * as the family side reads them, lib/requests/family.ts, and
 * parent_consents(), which still names a child whose pages their answer on
 * the consent page keeps closed, docs/parents-consent.md). A member of staff
 * whose own child is at the school may write to the office from the parent
 * side; that question stays theirs on the staff side too, as
 * request_side_of_me() says, so they are never shown it as one to answer
 * (#934), also when that child's admission was since taken back as entered in
 * error (#1593). A failed read throws, rather than showing it to them that way.
 */
export async function staffMe(db: Db, staffId: string): Promise<Me> {
  const [own, asked] = await Promise.all([db.rpc("my_own_children"), db.rpc("parent_consents")]);
  const children = readData(own) ?? [];
  const me = staffMeFrom(staffId, children);
  // A child named only by the consent page has no family page open to them, whichever of their other children do.
  const closed = (readData(asked) ?? []).map((c) => c.student_id).filter((id) => !me.childIds.has(id));
  return closed.length === 0 ? me : { ...me, childIds: new Set([...me.childIds, ...closed]), closedChildIds: new Set(closed) };
}

/** The same, from rows of my_own_children() already read. */
export function staffMeFrom(staffId: string, children: readonly { student_id: string; on_parent_side: boolean }[]): Me {
  return { staffId, childIds: new Set(children.map((c) => c.student_id)), noParentSide: !children.some((c) => c.on_parent_side) };
}

function toRecipient(row: RecipientRow): RequestRecipient {
  return {
    kind: row.kind as RequestToKind,
    staffId: row.staff_id,
    studentId: row.student_id,
    name: row.name,
    label: row.label,
    departmentId: row.department_id,
    claimedBy: row.claimed_by,
    handedAt: row.handed_at,
    accepted: row.accepted_at !== null,
    acceptedBy: row.accepted_by,
    firstReplyAt: row.first_reply_at,
    reachedAt: row.reached_at,
  };
}

/**
 * When the admin account was handed on to the signed-in person (staff.held_since), for sideOf: read only when the rows
 * hold a salary question their account asked, the one case it decides, so other lists cost no read.
 */
async function heldSinceFor(db: Db, rows: readonly RequestRow[], me: Me): Promise<string | null> {
  if (me.staffId === null || !rows.some((r) => r.about_pay === true && r.asker_kind === "staff" && r.asker_staff_id === me.staffId)) return null;
  return readData(await db.from("staff").select("held_since").eq("id", me.staffId).maybeSingle())?.held_since ?? null;
}

/**
 * When the admin account was handed on to the signed-in person, for one conversation: besides sideOf, its messages
 * written before then are the person before's, never "You" (20261223150000). Null for anyone it was never handed on to.
 */
async function myHeldSince(db: Db, me: Me): Promise<string | null> {
  if (me.staffId === null) return null;
  return readData(await db.from("staff").select("held_since").eq("id", me.staffId).maybeSingle())?.held_since ?? null;
}

/**
 * One request as every screen reads it. A substitution request's title says "today" as it was sent, and reads by
 * its day once that day has passed (coverTitleOn, #753), so Waiting for you, the bell, Messages and the Rahat bar
 * all show the same words. heldSince decides sideOf for a salary question the signed-in person's account asked.
 */
export function toSummary(row: RequestRow, recipient: RecipientRow | null, me: Me, heldSince: string | null = null, today: string = todayInIndia()): RequestSummary {
  const closesBy = row.closes_by === "register" ? "register" : null;
  return {
    id: row.id,
    schoolId: row.school_id,
    kind: row.kind as RequestKind,
    title: coverTitleOn({ title: row.title, closesBy, aboutOn: row.about_on, sentOn: row.sent_on }, today),
    state: row.state as RequestState,
    side: sideOf(row, me, heldSince),
    ...(me.noParentSide || (row.asker_student_id !== null && me.closedChildIds?.has(row.asker_student_id)) ? { noParentSide: true } : {}),
    askerKind: row.asker_kind as "staff" | "family",
    askerName: row.asker_name,
    askerStaffId: row.asker_staff_id,
    askerStudentId: row.asker_student_id,
    recipient: recipient ? toRecipient(recipient) : null,
    aboutStudentId: row.about_student_id,
    aboutSectionId: row.about_section_id,
    aboutOn: row.about_on,
    neededBy: row.needed_by,
    closesBy,
    sentAt: row.sent_at,
    sentOn: row.sent_on,
    lastMessageAt: row.last_message_at,
    lastMessageSide: row.last_message_side as "asker" | "recipient",
    expiresOn: row.expires_on,
    closedAt: row.closed_at,
    closedSide: row.closed_side as RequestSummary["closedSide"],
    closedBy: row.closed_by,
    declineReason: row.decline_reason as DeclineReason | null,
    declineWords: row.decline_words,
    handedOnLine: null,
  };
}

/**
 * Whether Rahat's close could be the admin account's hand-over's: any conversation Rahat closed as expired. Seven quiet
 * days close one so, and so does the hand-over (20261223150000), on any day: late work stays open past its last day
 * (requests_upkeep() never closes it), so the day it closed tells nothing, and only Rahat's hand-over line, which
 * handedOnLines() reads, says which it was (part 64's second review of #1571).
 */
export const handOverCouldClose = (r: Pick<RequestRow, "state" | "closed_side" | "closed_at">) =>
  r.state === "expired" && r.closed_side === "rahat" && r.closed_at !== null;

/** Rahat's hand-over line on each conversation the hand-over could have closed, read in batches of IDS_PER_READ ids. */
async function handedOnLines(db: Db, rows: readonly RequestRow[]): Promise<Map<string, string>> {
  const ids = rows.filter(handOverCouldClose).map((r) => r.id);
  if (ids.length === 0) return new Map();
  const read = await Promise.all(
    idBatches(ids).map(async (batch) => readData(await db.from("request_messages").select("request_id, body").in("request_id", batch).eq("line", "handed_on")) ?? []),
  );
  return new Map(read.flat().map((m) => [m.request_id, m.body]));
}

/**
 * How many conversations one read of a list takes at most: the newest
 * closed ones, and each page of the open ones, which are all read (#960).
 */
export const REQUEST_LIST_LIMIT = 200;

/**
 * How many ids one read names at most. A read puts every id of `.in()` in its address, and an address of
 * about 205 ids is refused ("URI too long": #442, #456), so a list of conversations, which names every
 * open one however many (#960) and up to 200 closed ones, is read about in batches of this many, Rahat's usual 50.
 */
export const IDS_PER_READ = 50;

/** The ids in batches of IDS_PER_READ, for reads that name each id in their address. */
export function idBatches(ids: readonly string[]): string[][] {
  const batches: string[][] = [];
  for (let i = 0; i < ids.length; i += IDS_PER_READ) batches.push(ids.slice(i, i + IDS_PER_READ));
  return batches;
}

/**
 * The rows read, each with its current recipient beside it, open ones first, then as read (newest first).
 * The recipients are asked for in batches of IDS_PER_READ ids, as one request names every id in its address.
 */
async function withRecipients(db: Db, rows: RequestRow[], me: Me): Promise<RequestSummary[]> {
  if (rows.length === 0) return [];
  const batches = idBatches(rows.map((r) => r.id));
  const read = await Promise.all(
    batches.map(async (ids) => readData(await db.from("request_recipients").select(RECIPIENT_COLUMNS).in("request_id", ids).eq("current", true)) ?? []),
  );
  const recipients = read.flat();
  const current = new Map(recipients.map((r) => [r.request_id, r]));
  const [heldSince, lines] = await Promise.all([heldSinceFor(db, rows, me), handedOnLines(db, rows)]);
  const today = todayInIndia();
  const list = rows.map((r) => ({ ...toSummary(r, current.get(r.id) ?? null, me, heldSince, today), handedOnLine: lines.get(r.id) ?? null }));
  return [...list.filter((r) => r.state === "open"), ...list.filter((r) => r.state !== "open")];
}

/**
 * Every open conversation at the given schools, the newest first. Read a
 * page of REQUEST_LIST_LIMIT at a time in the order of their ids, which
 * never change, each page starting after the last id of the one before: so
 * a conversation that gets a new message while the pages are read is
 * neither skipped nor read twice, as it could be in an order that a new
 * message changes. A read that fails throws (readData), never a short list.
 */
async function readEveryOpen(db: Db, schoolIds: readonly string[]): Promise<RequestRow[]> {
  const rows: RequestRow[] = [];
  let after: string | null = null;
  for (;;) {
    let query = db.from("requests").select(REQUEST_COLUMNS).in("school_id", [...schoolIds]).eq("state", "open");
    if (after !== null) query = query.gt("id", after);
    const page: RequestRow[] = readData(await query.order("id").limit(REQUEST_LIST_LIMIT)) ?? [];
    rows.push(...page);
    if (page.length < REQUEST_LIST_LIMIT) break;
    after = page[page.length - 1]!.id;
  }
  const at = (r: RequestRow) => Date.parse(r.last_message_at);
  return rows.sort((a, b) => at(b) - at(a) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/**
 * The person's conversations at the given schools, open ones first, then
 * the newest; `openOnly` for the lists that need only those still open.
 *
 * The open ones and the rest are read apart. The admin and the office read
 * every department's conversations, families' included, so at a busy school
 * one read of the newest 200 could be nearly all closed, and an open message
 * older than all of them would not be read: it would wait for nobody on the
 * home page, in the bell or in the Rahat bar, and drop out of the count of
 * messages nobody is handling (#949). Every open one is read, however many
 * (readEveryOpen, #960), since they decide what waits and what is counted;
 * of the rest, the newest REQUEST_LIST_LIMIT feed "For your information".
 */
export async function readRequests(db: Db, schoolIds: readonly string[], me: Me, opts: { openOnly?: boolean } = {}): Promise<RequestSummary[]> {
  if (schoolIds.length === 0) return [];
  const newestClosed = () =>
    db
      .from("requests")
      .select(REQUEST_COLUMNS)
      .in("school_id", [...schoolIds])
      .neq("state", "open")
      .order("last_message_at", { ascending: false })
      .limit(REQUEST_LIST_LIMIT);
  const [openRows, rest] = await Promise.all([readEveryOpen(db, schoolIds), opts.openOnly ? null : newestClosed()]);
  const closedRows = rest ? (readData(rest) ?? []) : [];
  // One that closed between the two reads comes back from both; its closed copy is the newer, as nothing reopens.
  const closed = new Set(closedRows.map((r) => r.id));
  return withRecipients(db, [...openRows.filter((r) => !closed.has(r.id)), ...closedRows], me);
}

/**
 * What a record's page asks about (R6): one child; or one Section's register
 * on one day, with the children on it that day, so a parent's "he was
 * present on the 3rd" shows beside the day it is about.
 */
export type RequestsAbout = { studentId: string } | { sectionId: string; on: string; studentIds: readonly string[] };

/**
 * The person's conversations about one record, open ones first, then the
 * newest (R6: the child's page, the register day). Row-level security keeps
 * them to the person's own, as asker or recipient, and their departments'
 * (every department's, for the admin): a record's page shows nobody else's. A family's request is always
 * about its own child (requests_family_about_check), and a request to a
 * family names the child it is about (send_request()), so the child's id
 * finds both. Ids come from the page's own reads, never from the address.
 */
export async function readRequestsAbout(db: Db, schoolId: string, me: Me, about: RequestsAbout): Promise<RequestSummary[]> {
  let query = db.from("requests").select(REQUEST_COLUMNS).eq("school_id", schoolId);
  if ("studentId" in about) {
    query = query.eq("about_student_id", about.studentId);
  } else {
    query = query.eq("about_on", about.on);
    query =
      about.studentIds.length > 0
        ? query.or(`about_section_id.eq.${about.sectionId},about_student_id.in.(${about.studentIds.join(",")})`)
        : query.eq("about_section_id", about.sectionId);
  }
  const rows = readData(await query.order("last_message_at", { ascending: false }).limit(REQUEST_LIST_LIMIT)) ?? [];
  return withRecipients(db, rows, me);
}

/** One conversation and its messages in order, or null when the person may not read it. */
export async function readConversation(db: Db, requestId: string, me: Me): Promise<Conversation | null> {
  const row = readData(await db.from("requests").select(REQUEST_COLUMNS).eq("id", requestId).maybeSingle());
  if (!row) return null;
  const [recipient, messages, heldSince] = await Promise.all([
    db.from("request_recipients").select(RECIPIENT_COLUMNS).eq("request_id", requestId).eq("current", true).maybeSingle(),
    db
      .from("request_messages")
      .select("id, side, author_name, author_user_id, body, choice, drafted, line, sent_at")
      .eq("request_id", requestId)
      .order("sent_at", { ascending: true })
      .order("id", { ascending: true }),
    myHeldSince(db, me),
  ]);
  /** Written by the person before: the account keeps its sign-in, so their messages carry it, yet they are not the reader's. */
  const before = (sentAt: string) => heldSince !== null && Date.parse(sentAt) < Date.parse(heldSince);
  const read = readData(messages) ?? [];
  return {
    request: { ...toSummary(row, readData(recipient), me, heldSince), handedOnLine: read.find((m) => m.line === "handed_on")?.body ?? null },
    messages: read.map((m) => ({
      id: m.id,
      side: m.side as RequestMessage["side"],
      authorName: m.author_name,
      authorUserId: before(m.sent_at) ? null : m.author_user_id,
      body: m.body,
      choice: m.choice,
      drafted: m.drafted,
      line: m.line,
      sentAt: m.sent_at,
    })),
  };
}

/**
 * Who the person may write to at a school, in the picker's order: as a
 * parent, about one of their children; as staff, about a child or about
 * nobody (request_people(), which answers nothing for anyone else).
 */
export async function readRequestPeople(db: Db, schoolId: string, side: "staff" | "parent", studentId: string | null): Promise<RequestPerson[]> {
  const rows =
    readData(await db.rpc("request_people", { s: schoolId, p_side: side, ...(studentId ? { p_student: studentId } : {}) })) ?? [];
  return rows.map((r) => ({
    kind: r.kind as RequestToKind,
    staffId: r.staff_id,
    studentId: r.student_id,
    departmentId: null,
    name: r.name,
    label: r.label,
    via: r.via,
    sortOrder: r.sort_order,
  }));
}

/**
 * Where a department sits in the picker's order: beside the office (3),
 * before the plain colleagues (4 and on), so it shows before a name is typed
 * (lib/requests/messages.ts, pickerMatches).
 */
export const DEPARTMENT_SORT_ORDER = 3;

/**
 * The departments a member of staff may write to at their school, in the
 * school's order (request_departments(), migration 20261121180000): switched
 * on, with someone on Rahat in it besides them, and not the Office, which
 * the address book already offers as "The office". Each is offered with what
 * it is for. Parents write only to the office, so they are never asked.
 */
export async function readRequestDepartments(db: Db, schoolId: string): Promise<RequestPerson[]> {
  const rows = readData(await db.rpc("request_departments", { s: schoolId })) ?? [];
  return rows.map((d) => ({
    kind: "department" as const,
    staffId: null,
    studentId: null,
    departmentId: d.department_id,
    name: d.name,
    label: d.purpose,
    via: "department",
    sortOrder: DEPARTMENT_SORT_ORDER,
  }));
}

/**
 * The address book with the departments in it: each department right after
 * the office, or, with no office offered, before the first plain colleague,
 * so the picker's order stays the address book's.
 */
export function withDepartments(people: readonly RequestPerson[], departments: readonly RequestPerson[]): RequestPerson[] {
  if (departments.length === 0) return [...people];
  const office = people.findIndex((p) => p.kind === "office");
  const at = office >= 0 ? office + 1 : (() => {
    const colleague = people.findIndex((p) => p.sortOrder > DEPARTMENT_SORT_ORDER);
    return colleague >= 0 ? colleague : people.length;
  })();
  return [...people.slice(0, at), ...departments, ...people.slice(at)];
}

/**
 * One of the departments a member of staff is in today, as Messages names
 * it, whether it is switched on, and whether they are its head today (the
 * headship's own days, as heads_department_today() reads them).
 */
export type MyDepartment = { name: string; on: boolean; head: boolean };

/**
 * The departments a member of staff is in today, by the database's own rule
 * (my_departments_today(), migration 20261121180000): a place whose days
 * cover today (department_members, which every member of staff reads), of a
 * person who has joined the school and not left it. By id, with each
 * department's name as a sentence says it ("the office" for the Office), in
 * the school's order, whether it is switched on and whether they head it
 * today (the head's list and "Hand to", D4 part two). A department switched
 * off is kept: its people still read what reached it before, but nothing new
 * does (send_request() sends its work on, and requests_upkeep() moves its
 * open items on at its next run), so only the ones switched on are said to
 * receive messages. A department's item nobody is
 * handling waits for the person (lib/requests/news.ts); the admin reads every
 * department's items, but they wait only for its own people. A failed read
 * throws, as every page read does.
 */
export async function readMyDepartments(db: Db, schoolId: string, staffId: string, today: string): Promise<Map<string, MyDepartment>> {
  const rows =
    readData(
      await db
        .from("department_members")
        .select("department_id, valid_to, is_head, head_from, head_to, departments(name, built_in_key, sort_order, is_on), staff(joined_on, left_on)")
        .eq("school_id", schoolId)
        .eq("staff_id", staffId)
        .lte("valid_from", today)
        .or(`valid_to.is.null,valid_to.gte.${today}`),
    ) ?? [];
  const current = rows.filter((r) => {
    const joined = r.staff?.joined_on ?? null;
    const left = r.staff?.left_on ?? null;
    return (joined === null || joined <= today) && (left === null || left >= today);
  });
  const sorted = [...current].sort((a, b) => (a.departments?.sort_order ?? 0) - (b.departments?.sort_order ?? 0));
  return new Map(
    sorted.map(
      (r) =>
        [
          r.department_id,
          {
            name: r.departments?.built_in_key === "office" ? "the office" : (r.departments?.name ?? "a department"),
            on: r.departments?.is_on ?? false,
            head: headshipOn({ to: r.valid_to, isHead: r.is_head, headFrom: r.head_from, headTo: r.head_to }, today) === "now",
          },
        ] as const,
    ),
  );
}

/** Someone a department's head may hand its work to; `userId` is their sign-in, to leave out a child's own parent. */
export type DepartmentPerson = { staffId: string; userId: string; name: string };

/**
 * Whom "Hand to" may offer on a department's open request, by the
 * database's rule (request_hand_to_today(), migration 20261222060000): the
 * people hand_request() takes, so a salary question offers only those who
 * look after salaries (audit F-129). Empty unless the signed-in person heads
 * the department today or is the admin. A failed read throws.
 */
export async function readHandToToday(db: Db, requestId: string): Promise<Set<string>> {
  const rows = readData(await db.rpc("request_hand_to_today", { p_request_id: requestId })) ?? [];
  return new Set(rows.filter((id): id is string => typeof id === "string"));
}

/**
 * Who is in a department today and on Rahat, by the database's rule
 * (department_people_today(), migration 20261121180000): a place whose days
 * cover today, of someone who signs in, has joined and has not left. These
 * are the people "Hand to" offers (hand_request() checks them again), by
 * name. A failed read throws.
 */
export async function readDepartmentPeopleToday(db: Db, schoolId: string, departmentId: string, today: string): Promise<DepartmentPerson[]> {
  const rows =
    readData(
      await db
        .from("department_members")
        .select("staff_id, staff(full_name, user_id, joined_on, left_on)")
        .eq("school_id", schoolId)
        .eq("department_id", departmentId)
        .lte("valid_from", today)
        .or(`valid_to.is.null,valid_to.gte.${today}`),
    ) ?? [];
  const people = new Map<string, DepartmentPerson>();
  for (const r of rows) {
    const s = r.staff;
    if (!s || s.user_id === null) continue;
    if (s.joined_on !== null && s.joined_on > today) continue;
    if (s.left_on !== null && s.left_on < today) continue;
    people.set(r.staff_id, { staffId: r.staff_id, userId: s.user_id, name: s.full_name?.trim() || "A colleague" });
  }
  return [...people.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * The sign-ins of a child's parents who have said the child is theirs: the
 * same confirmed link is_guardian_of() and hand_request() read (confirmed by
 * that sign-in, and not denied by it). A family's message is never handed to
 * one of them. What row-level security hides is simply left out, and
 * hand_request() still refuses such a person. A failed read throws.
 */
export async function readConfirmedParentUsers(db: Db, schoolId: string, studentId: string): Promise<Set<string>> {
  const rows =
    readData(
      await db
        .from("student_guardians")
        .select("confirmed_at, confirmed_by, denied_at, denied_by, guardians(user_id)")
        .eq("school_id", schoolId)
        .eq("student_id", studentId),
    ) ?? [];
  const users = new Set<string>();
  for (const r of rows) {
    const user = r.guardians?.user_id ?? null;
    if (user === null || r.confirmed_at === null || r.confirmed_by !== user) continue;
    if (r.denied_at !== null && r.denied_by === user) continue;
    users.add(user);
  }
  return users;
}
