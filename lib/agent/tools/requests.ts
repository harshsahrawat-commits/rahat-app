/**
 * Messages, for every member of staff (capability 3, R11;
 * docs/communication.md, section 3): the person's
 * conversations and one conversation read through, a message Rahat writes
 * for them to a colleague, the office, one of the school's other departments
 * (Finance, Medical: docs/departments.md) or a child's parents, and a
 * reply on one of their conversations, each proposed as a card.
 *
 * "Ask the office whether Aarav's TC form came in" first looks in what the
 * person may read (the plan's "look first": the draft tool's description
 * sends Rahat to its other reads, and a message is proposed only for what
 * the records don't hold). Then it proposes "Send this to the office?" with
 * the words Rahat wrote, which sends nothing until the person presses
 * Approve (lib/agent/changes/requests.ts and ./requests-run.ts in that
 * folder). Whom it goes to is suggested from the person's words ("Aarav's
 * Hindi teacher", "the office", "Mr Verma") and matched only against the
 * address book the database answers for them (request_people() and
 * request_departments(), the New message picker's list), never made up: a
 * name it doesn't hold is answered with the people it does, for Rahat to ask
 * which.
 *
 * Every read runs under the person's own sign-in, through the Messages
 * pages' own reads (lib/requests/read.ts), so Rahat sees the conversations
 * the person's Messages shows, no more: a request is readable by its two
 * sides only.
 *
 * The reads are handed in, so the tests run without a database.
 */

import { z } from "zod";
import { searchChildren, type Reader } from "@/app/[school]/students/read";
import { REQUEST_KINDS, REQUEST_LIMITS, type RequestKind } from "@/lib/requests/compose";
import {
  actionsFor,
  authorOf,
  closingLine,
  isDepartmentRequest,
  isYourTurn,
  MESSAGES_WORDS,
  onStaffLists,
  withWhom,
  type ConversationActions,
} from "@/lib/requests/messages";
import {
  readConversation,
  staffMe,
  readMyDepartments,
  readRequestDepartments,
  readRequestPeople,
  readRequests,
  withDepartments,
  type Conversation,
  type RequestPerson,
  type RequestSummary,
} from "@/lib/requests/read";
import { readData } from "@/lib/supabase/read-guard";
import { CARD_WAITING } from "../cards";
import { MESSAGE_TOOL, MessageDraft, messageTitle, REPLY_NEEDS_MAX, REPLY_TOOL, ReplyDraft, replyTitle } from "../changes/requests";
import type { StaffToolContext } from "./context";
import type { AnyRahatTool, PageLink, RahatTool } from "./shape";

/** The newest conversations one read lists, open ones first. */
export const MESSAGES_SHOWN = 20;

/** How many buttons under Rahat's answer open a conversation. */
const LINKS_SHOWN = 3;

/** How much of one message a read hands back. */
const WORDS_SHOWN = 1200;

/** How many people a "whom do you mean?" answer names. */
const PEOPLE_SHOWN = 20;

export type FoundChild = { id: string; name: string };

export type RequestReads = {
  /** The person's own staff id at the school, or null when they have none there. */
  me(ctx: StaffToolContext): Promise<string | null>;
  /** The person's conversations, open ones first, then the newest (the Messages page's list). */
  list(ctx: StaffToolContext, staffId: string): Promise<RequestSummary[]>;
  /** One conversation with its messages, or null when the person may not read it. */
  conversation(ctx: StaffToolContext, requestId: string, staffId: string): Promise<Conversation | null>;
  /** Whom the person may write to, about a child or about nobody (request_people()). */
  people(ctx: StaffToolContext, studentId: string | null): Promise<RequestPerson[]>;
  /**
   * The school's departments the person may write to besides the office
   * (request_departments()), as the New message picker offers them; none
   * when left out.
   */
  writeToDepartments?(ctx: StaffToolContext): Promise<RequestPerson[]>;
  /** The children the Students page finds for the person by a name or admission number. */
  children(ctx: StaffToolContext, search: string): Promise<FoundChild[]>;
  /** The children's names, by id, for the conversations that name one. */
  names(ctx: StaffToolContext, ids: readonly string[]): Promise<Map<string, string>>;
  /**
   * The departments the person is in today, whose messages nobody is
   * handling wait for them ("your turn"); none when left out.
   */
  departments?(ctx: StaffToolContext, staffId: string): Promise<ReadonlyMap<string, unknown>>;
};

export const REAL_REQUEST_READS: RequestReads = {
  async me(ctx) {
    const row = readData(await ctx.db.from("staff").select("id").eq("school_id", ctx.schoolId).eq("user_id", ctx.userId).maybeSingle());
    return row?.id ?? null;
  },
  // A question the person's own family wrote from the parent side is theirs here too (#934).
  list: async (ctx, staffId) => readRequests(ctx.db, [ctx.schoolId], await staffMe(ctx.db, staffId)),
  conversation: async (ctx, requestId, staffId) => readConversation(ctx.db, requestId, await staffMe(ctx.db, staffId)),
  people: (ctx, studentId) => readRequestPeople(ctx.db, ctx.schoolId, "staff", studentId),
  writeToDepartments: (ctx) => readRequestDepartments(ctx.db, ctx.schoolId),
  async children(ctx, search) {
    const reader: Reader = { supabase: ctx.db, schoolId: ctx.schoolId };
    return (await searchChildren(reader, search, ctx.today)).children.map((c) => ({ id: c.id, name: c.name }));
  },
  async names(ctx, ids) {
    if (ids.length === 0) return new Map();
    const rows = readData(await ctx.db.from("students").select("id, full_name").eq("school_id", ctx.schoolId).in("id", [...ids])) ?? [];
    return new Map(rows.map((s) => [s.id, s.full_name]));
  },
  departments: (ctx, staffId) => readMyDepartments(ctx.db, ctx.schoolId, staffId, ctx.today),
};

/** The person's departments, read only when a department's message is among the conversations. */
async function departmentsFor(
  reads: RequestReads,
  ctx: StaffToolContext,
  staffId: string,
  requests: readonly RequestSummary[],
): Promise<ReadonlyMap<string, unknown>> {
  return reads.departments && requests.some(isDepartmentRequest) ? reads.departments(ctx, staffId) : new Map();
}

/** The child a conversation is about, or whose family wrote or was written to. */
function childOf(r: RequestSummary): string | null {
  return r.aboutStudentId ?? r.askerStudentId ?? r.recipient?.studentId ?? null;
}

const STATE_WORDS = MESSAGES_WORDS.states;
/** What the person may still press on an open conversation, in words, as the conversation's buttons read. */
const MAY: Record<keyof ConversationActions, string> = { reply: "write again", accept: "say they'll do it", done: "mark it done", decline: "decline", withdraw: "take it back" };
const KIND_WORDS: Record<RequestKind, string> = { question: "a question", task: "something to do" };
const cut = (s: string) => (s.length <= WORDS_SHOWN ? s : `${s.slice(0, WORDS_SHOWN - 1)}…`);
const personWords = (p: Pick<RequestPerson, "kind" | "name" | "label">) =>
  p.kind === "department" ? `${p.name} (a department${p.label ? `: ${p.label}` : ""})` : p.label ? `${p.name}, ${p.label}` : p.name;

/** Words a "to" carries that name nobody: courtesy titles, small words, a possessive's "s". */
const NOT_A_NAME = new Set(["the", "of", "to", "for", "and", "s", "mr", "mrs", "ms", "miss", "dr", "sir", "madam", "maam", "ma", "ji", "sri", "shri", "smt"]);
/** Words that only say "a department" around its name: "the Finance department", "the HR team". */
const DEPARTMENT_WORDS = new Set(["department", "departments", "dept", "team"]);

// "ma'am" is one word, which would otherwise split at its apostrophe into "ma" and an "am" that fits nobody's name (#734).
const tokens = (s: string) =>
  s
    .normalize("NFC")
    .toLowerCase()
    .replace(/\bma['’]am\b/gu, "maam")
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter(Boolean);

const OFFICE = /\boffice\b|ऑफिस|दफ़्तर|दफ्तर/i;
const FAMILY = /\b(parents?|family|mother|father|mum|mom|dad|mummy|papa|guardians?)\b|माता|पिता|अभिभावक/i;
const TEACHER = /teacher|sir|madam|ma'am|टीचर|शिक्षक/i;

export type Picked = { kind: "one"; person: RequestPerson } | { kind: "several"; people: RequestPerson[] } | { kind: "none" };

/**
 * The person the words name, from the address book alone: a department by
 * its whole name ("Finance", "the Accounts office" when the school calls
 * Finance that); "the office"; a child's parents; a colleague by any of
 * their names ("Mr Verma", "Tarun"), or a department by words of its name;
 * or a colleague by their role ("Class teacher", "Aarav's Hindi teacher"),
 * with the child's own name left out of the match. Several fit: the Class
 * teacher before a co-Class teacher, else all of them, for Rahat to ask
 * which.
 */
export function pickPerson(people: readonly RequestPerson[], asked: string, childName: string | null): Picked {
  // A department's whole name first, so a school's "Accounts office" is that department and not the office.
  const named = tokens(asked).filter((t) => !NOT_A_NAME.has(t) && !DEPARTMENT_WORDS.has(t)).join(" ");
  const whole = named ? people.filter((p) => p.kind === "department" && tokens(p.name).filter((t) => !NOT_A_NAME.has(t) && !DEPARTMENT_WORDS.has(t)).join(" ") === named) : [];
  if (whole.length === 1) return { kind: "one", person: whole[0]! };
  if (OFFICE.test(asked) && !TEACHER.test(asked)) {
    const office = people.find((p) => p.kind === "office");
    return office ? { kind: "one", person: office } : { kind: "none" };
  }
  if (FAMILY.test(asked) && !TEACHER.test(asked)) {
    const family = people.find((p) => p.kind === "family");
    return family ? { kind: "one", person: family } : { kind: "none" };
  }
  const child = new Set(childName ? tokens(childName) : []);
  const wanted = tokens(asked).filter((t) => !NOT_A_NAME.has(t) && !child.has(t));
  if (wanted.length === 0) return { kind: "none" };
  const fits = people.filter((p) => {
    if (p.kind === "department") {
      // By words of its name alone; what it is for is a hint for the person, not a name.
      const has = tokens(p.name);
      const own = wanted.filter((w) => !DEPARTMENT_WORDS.has(w));
      return own.length > 0 && own.every((w) => has.some((h) => h === w || h.startsWith(w)));
    }
    if (p.kind !== "staff") return false;
    const has = tokens(`${p.name} ${p.label ?? ""}`);
    return wanted.every((w) => has.some((h) => h === w || h.startsWith(w)));
  });
  if (fits.length === 1) return { kind: "one", person: fits[0]! };
  if (fits.length === 0) return { kind: "none" };
  const main = fits.filter((p) => p.via === "class_teacher" && !p.label?.startsWith("Co-"));
  if (main.length === 1 && fits.every((p) => p.via === "class_teacher")) return { kind: "one", person: main[0]! };
  return { kind: "several", people: fits };
}

/** The other side of a conversation, from where the person stands. */
function otherSide(r: RequestSummary): string {
  if (r.side === "asker") return !r.recipient || r.recipient.kind === "office" ? "the office" : r.recipient.name;
  return r.askerName;
}

export function requestTools(ctx: StaffToolContext, reads: RequestReads = REAL_REQUEST_READS): AnyRahatTool[] {
  const href = (id: string) => `/${ctx.slug}/messages/${id}`;
  const notStaff = { output: { notFound: "This person has no staff record at this school, so they have no Messages here." }, line: "No staff record" };

  const myMessages: RahatTool<{ open: boolean }> = {
    name: "my_messages",
    does: "read",
    description:
      "This person's conversations in Messages, with colleagues, the office and children's parents, open ones first, then the newest: each one's id, title, whether it is a question or something to do, with whom (\"To Ritu Sharma, Class teacher of 4-A\", \"From Pooja Mehta\"), the child it is about, whether it is open, whether it waits on this person (their turn), a day it is needed by, and when its last message came. open: true for only the open ones.",
    input: z.object({ open: z.boolean().describe("true for only the conversations still open") }),
    async run({ open }) {
      const staffId = await reads.me(ctx);
      if (!staffId) return notStaff;
      // A question their own family wrote from the parent side lives there, as in Messages (#934).
      const all = (await reads.list(ctx, staffId)).filter((r) => onStaffLists(r, staffId));
      const rows = open ? all.filter((r) => r.state === "open") : all;
      if (rows.length === 0) return { output: { none: open ? "No open conversations." : MESSAGES_WORDS.none }, line: "No conversations" };
      const shown = rows.slice(0, MESSAGES_SHOWN);
      const names = await reads.names(ctx, [...new Set(shown.map(childOf).filter((id): id is string => id !== null))]);
      const departments = await departmentsFor(reads, ctx, staffId, shown);
      const links: PageLink[] = shown.slice(0, LINKS_SHOWN).map((r) => ({ href: href(r.id), title: `Conversation: ${r.title}` }));
      return {
        output: {
          conversations: shown.map((r) => {
            const child = childOf(r);
            return {
              id: r.id,
              title: r.title,
              kind: KIND_WORDS[r.kind],
              withWhom: withWhom(r),
              ...(child && names.has(child) ? { about: names.get(child) } : {}),
              state: STATE_WORDS[r.state],
              ...(r.state === "open" ? { yourTurn: isYourTurn(r, staffId, ctx.today, departments, ctx.who.admin) } : {}),
              ...(r.neededBy ? { neededBy: r.neededBy } : {}),
              lastMessageAt: r.lastMessageAt,
            };
          }),
          ...(rows.length > MESSAGES_SHOWN ? { olderNotListed: rows.length - MESSAGES_SHOWN } : {}),
        },
        line: `${rows.length} ${rows.length === 1 ? "conversation" : "conversations"}`,
        links,
      };
    },
  };

  const readMessage: RahatTool<{ id: string }> = {
    name: "read_message",
    does: "read",
    description:
      "One of this person's conversations read through, by the id my_messages gave: its title, with whom (askedBy says whether that is a child's parent or a colleague), the child it is about, every message in order with who wrote it and when, whether it is open and waits on this person, and what they may still do on it (write again, say they'll do it, mark it done, decline, take it back).",
    input: z.object({ id: z.guid().describe("The conversation's id, from my_messages") }),
    async run({ id }) {
      const staffId = await reads.me(ctx);
      if (!staffId) return notStaff;
      const found = await reads.conversation(ctx, id, staffId);
      if (!found) return { output: { notFound: "No conversation of this person's has that id." }, line: "No such conversation" };
      const { request: r, messages } = found;
      const child = childOf(r);
      const names = child ? await reads.names(ctx, [child]) : new Map<string, string>();
      const departments = await departmentsFor(reads, ctx, staffId, [r]);
      const can = actionsFor(r, staffId);
      const closed = closingLine(r, { userId: ctx.userId, messages });
      return {
        output: {
          title: r.title,
          kind: KIND_WORDS[r.kind],
          withWhom: withWhom(r),
          // A name alone does not say it, and what a reply may hold depends on it.
          ...(r.side === "recipient" ? { askedBy: r.askerKind === "family" ? "a child's parent" : "a colleague" } : {}),
          ...(child && names.has(child) ? { about: names.get(child) } : {}),
          state: STATE_WORDS[r.state],
          ...(r.state === "open" ? { yourTurn: isYourTurn(r, staffId, ctx.today, departments, ctx.who.admin) } : {}),
          ...(r.neededBy ? { neededBy: r.neededBy } : {}),
          messages: messages.map((m) => ({
            from: authorOf(m, ctx.userId, r),
            words: cut(m.body),
            ...(m.choice ? { pressed: m.choice.replace(/_/g, " ") } : {}),
            at: m.sentAt,
          })),
          ...(closed ? { ended: closed } : {}),
          ...(r.state === "open" ? { mayStill: (Object.keys(MAY) as (keyof ConversationActions)[]).filter((k) => can[k]).map((k) => MAY[k]) } : {}),
        },
        line: `${messages.length} ${messages.length === 1 ? "message" : "messages"}`,
        links: [{ href: href(r.id), title: `Conversation: ${r.title}` }],
      };
    },
  };

  type DraftAsk = { to: string; about: string | null; kind: RequestKind; title: string; body: string; neededBy: string | null };

  const draftMessage: RahatTool<DraftAsk> = {
    name: MESSAGE_TOOL,
    does: "draft",
    description: [
      "Proposes a message from this person to someone at the school as a card, with the words written for them: a colleague, the office, one of the school's other departments (such as Finance or Medical, where everyone in it can read it and whoever opens it first handles it; school_departments says which department does what), or a child's parents. It sends nothing: the person reads it on the card, edits it if they like, and presses Approve, Edit or Decline, and Approve sends it to the other person's Messages.",
      "Look first: before proposing one, look for the answer with your other tools in what this person may read (the calendars, notices, the register, a child's details, their documents and diary). When the answer is there, give it and propose nothing. Propose a message only for what the records don't hold, or when the person wants someone to do something or to be told something.",
      "Write it as the person would: in their voice, first person, short and polite, saying what they need and by when, with a title of a few words. Add no fact they did not give.",
      "A word to one child's parents about that child (\"write to Aarav's parents that he left his water bottle in class\") is a message to them, not a notice.",
      'to is whom, in the person\'s words: a colleague\'s name ("Mr Verma"), a role ("Class teacher", "Hindi teacher"), "the office", a department by its name ("Finance"), or a child\'s parents ("Aarav\'s parents"). about names the child it is about, by name or admission number: needed for a child\'s parents, and for a child\'s teachers by their role; null otherwise.',
      "kind is question when they want an answer in words, task when they want something done (\"take 3-A's register today\"). neededBy is a day they must answer or do it by, only when the person gave one.",
      "When it answers with the people who fit, or the children a name fits, ask the person which they mean. Never write to a child.",
    ].join(" "),
    input: z.object({
      to: z.string().trim().min(1).max(160).describe('Whom, in the person\'s words: "Mr Verma", "the office", "Finance", "Class teacher", "Aarav\'s parents"'),
      about: z.string().trim().min(1).max(120).nullable().describe("The child it is about, by name or admission number, or null"),
      kind: z.enum(REQUEST_KINDS),
      title: z.string().trim().min(1).max(REQUEST_LIMITS.title).describe("A few words they'll see in their list"),
      body: z.string().trim().min(1).max(REQUEST_LIMITS.body).describe("The message"),
      neededBy: z.iso.date().nullable().describe("YYYY-MM-DD, or null"),
    }),
    async run({ to, about, kind, title, body, neededBy }) {
      if (neededBy !== null && neededBy < ctx.today) return { output: { notProposed: `The day ${neededBy} has passed (today is ${ctx.today}).` }, line: "A day that has passed" };

      let child: FoundChild | null = null;
      if (about !== null) {
        const asked = about.replace(/['’]s$/i, "");
        const found = await reads.children(ctx, asked);
        const same = found.filter((c) => c.name.toLowerCase() === asked.toLowerCase());
        const pick = found.length === 1 ? found[0]! : same.length === 1 ? same[0]! : null;
        if (!pick) {
          return found.length === 0
            ? { output: { notProposed: `No child within this person's reach matches "${about}".` }, line: "No such child" }
            : { output: { notProposed: `More than one child matches "${about}". Ask the person which.`, children: found.map((c) => c.name) }, line: "Several children match" };
        }
        child = pick;
      }

      const [book, departments] = await Promise.all([reads.people(ctx, child?.id ?? null), reads.writeToDepartments ? reads.writeToDepartments(ctx) : []]);
      const people = withDepartments(book, departments);
      if (people.length === 0) return { output: { notProposed: "There's nobody this person can write to at the school on Rahat yet." }, line: "Nobody to write to" };
      const picked = pickPerson(people, to, child?.name ?? null);
      if (picked.kind !== "one") {
        const offered = picked.kind === "several" ? picked.people : people;
        const familyNote = FAMILY.test(to) && !child ? " To write to a child's parents, name the child in about." : "";
        return {
          output: {
            notProposed:
              picked.kind === "several"
                ? `More than one person fits "${to}". Ask the person which.`
                : `Nobody this person may write to fits "${to}".${familyNote} These are the people they may write to.`,
            people: offered.slice(0, PEOPLE_SHOWN).map(personWords),
            ...(offered.length > PEOPLE_SHOWN ? { more: offered.length - PEOPLE_SHOWN } : {}),
          },
          line: picked.kind === "several" ? "Several people fit" : "Nobody fits",
        };
      }
      const person = picked.person;
      const proposal = {
        toKind: person.kind,
        toStaffId: person.kind === "staff" ? person.staffId : null,
        ...(person.kind === "department" ? { toDepartmentId: person.departmentId } : {}),
        to: person.name,
        // A department's line on the card is its name alone, as Messages says it ("To Finance").
        toLabel: person.kind === "department" ? null : person.label,
        kind,
        title: title.replace(/\s+/g, " ").trim(),
        body,
        aboutStudentId: child?.id ?? null,
        aboutName: child?.name ?? null,
        neededBy,
      };
      const checked = MessageDraft.safeParse(proposal);
      if (!checked.success) return { output: { notProposed: "This message could not be put on a card." }, line: "Nothing to propose" };
      return {
        output: { waiting: CARD_WAITING, to: personWords(person) },
        line: `Card waiting: a message to ${personWords(person)}`,
        card: { tool: MESSAGE_TOOL, title: messageTitle(checked.data), proposal: checked.data, cannotUndo: true },
      };
    },
  };

  const draftReply: RahatTool<{ id: string; body: string; needs?: string }> = {
    name: REPLY_TOOL,
    does: "draft",
    description:
      "Proposes this person's reply on one of their open conversations as a card, by the id my_messages gave, with the words written for them from what they said: in their voice, first person, short and polite, answering what was asked; read_message first to see it. Add no fact they did not give. When Rahat prepares a reply by itself (a note says so), the facts come only from what your reads found, and a piece they didn't find (a fact the records don't hold, or the person's own decision) is left as a blank in square brackets for the person to fill in, with needs saying why. It sends nothing: the person reads it on the card, edits it if they like, and Approve sends it to the other side; a reply with a blank still in it can't be sent.",
    input: z.object({
      id: z.guid().describe("The conversation's id, from my_messages"),
      body: z.string().trim().min(1).max(REQUEST_LIMITS.body).describe("The reply"),
      needs: z
        .string()
        .trim()
        .min(1)
        .max(REPLY_NEEDS_MAX)
        .regex(/^[^\r\n]*$/)
        .optional()
        .describe("Only when the reply has a blank in square brackets, or leaves out something the message asked for: one line, addressed to this person, on what they need to fill in and why, or what you left out, such as \"Your records don't say which chapters are in Friday's test.\""),
    }),
    async run({ id, body, needs }) {
      const staffId = await reads.me(ctx);
      if (!staffId) return notStaff;
      const found = await reads.conversation(ctx, id, staffId);
      if (!found) return { output: { notProposed: "No conversation of this person's has that id." }, line: "No such conversation" };
      const r = found.request;
      if (!actionsFor(r).reply) return { output: { notProposed: `That conversation is closed (${STATE_WORDS[r.state].toLowerCase()}), so nobody can write on it again.` }, line: "Closed" };
      const proposal = { requestId: r.id, to: otherSide(r), title: r.title, body, ...(needs ? { needs } : {}) };
      const checked = ReplyDraft.safeParse(proposal);
      if (!checked.success) return { output: { notProposed: "This reply could not be put on a card." }, line: "Nothing to propose" };
      return {
        output: { waiting: CARD_WAITING, to: checked.data.to },
        line: `Card waiting: a reply to ${checked.data.to}`,
        card: { tool: REPLY_TOOL, title: replyTitle(checked.data.to), proposal: checked.data, cannotUndo: true },
      };
    },
  };

  return [draftMessage, draftReply, myMessages, readMessage];
}

