/**
 * Messages, for a parent in their own Rahat (capability 3, R11;
 * docs/communication.md, the owner's example and its three steps):
 * their conversations with the school about their children at this school,
 * one read through, and a message to the school or a reply on a
 * conversation, each proposed as a card the parent sends.
 *
 * "What chapters are in next week's Hindi test?" is first looked for in
 * what the parent may read (step 1: the parent's other reads, the notices,
 * the calendar, the welcome guide). Only when it isn't there does Rahat
 * propose "Send this to Meera Iyer?" (step 3), to someone the address book
 * offers the parent for that child (request_people(): the child's Class
 * teacher and subject teachers, the office, the principal, and the school's
 * other staff when the school allows), matched from the parent's words
 * ("the Hindi teacher", "the office", "Ritu ma'am") and never made up.
 *
 * Every read is one the parent's own Messages makes, under the parent's own
 * sign-in (lib/requests/read.ts): a request is readable by its two sides
 * only. A chat is at one school, so the reads keep to the parent's children
 * there. Nothing here runs a model of its own: the parent's Messages page
 * stays the place their own presses are made.
 *
 * The reads are handed in, so the tests run without a database.
 */

import { z } from "zod";
import { REQUEST_LIMITS } from "@/lib/requests/compose";
import { familyMe, readFamily, readFamilyConversation, readFamilyRequests } from "@/lib/requests/family";
import { conversationHref, familyActions, familyWithWhom, isFamilyTurn, requestChild } from "@/lib/requests/family-messages";
import { MESSAGES_WORDS } from "@/lib/requests/messages";
import { readRequestPeople, type Conversation, type Me, type RequestPerson, type RequestSummary } from "@/lib/requests/read";
import { CARD_WAITING } from "../cards";
import { ParentMessage, parentMessageTitle, ParentReply, PARENT_MESSAGE_TOOL, PARENT_REPLY_TOOL } from "../changes/parent-messages";
import { findChild } from "./parent-child";
import type { ParentToolContext } from "./parents";
import { pickPerson } from "./requests";
import type { AnyRahatTool, PageLink, RahatTool } from "./shape";

/** The newest conversations one read lists, open ones first. */
export const FAMILY_MESSAGES_SHOWN = 20;

const LINKS_SHOWN = 3;
const WORDS_SHOWN = 1200;
const PEOPLE_SHOWN = 20;

export type FamilyRequestReads = {
  /** Who the parent is to a conversation: every child of theirs, one taken off the school's record too (#1593). */
  me(ctx: ParentToolContext): Promise<Me>;
  /** The family's conversations at this school, open ones first, then the newest (the parent's Messages list); never one the parent holds as staff (#1942). */
  list(ctx: ParentToolContext, me: Me): Promise<RequestSummary[]>;
  /** One conversation with its messages, or null when the parent may not read it. */
  conversation(ctx: ParentToolContext, requestId: string, me: Me): Promise<Conversation | null>;
  /** Whom the parent may write to about one of their children (request_people()). */
  people(ctx: ParentToolContext, childId: string): Promise<RequestPerson[]>;
};

export const REAL_FAMILY_REQUEST_READS: FamilyRequestReads = {
  me: async (ctx) => {
    const own = await readFamily(ctx.db);
    if (!own.ok) throw own.error;
    return familyMe(own.children);
  },
  list: (ctx, me) => readFamilyRequests(ctx.db, [ctx.schoolId], me),
  conversation: (ctx, requestId, me) => readFamilyConversation(ctx.db, requestId, me),
  people: (ctx, childId) => readRequestPeople(ctx.db, ctx.schoolId, "parent", childId),
};

const STATE_WORDS = MESSAGES_WORDS.states;
const cut = (s: string) => (s.length <= WORDS_SHOWN ? s : `${s.slice(0, WORDS_SHOWN - 1)}…`);
const personWords = (p: Pick<RequestPerson, "name" | "label">) => (p.label ? `${p.name}, ${p.label}` : p.name);

/** The school's side of a conversation, from the family's: whom a reply goes to. */
function schoolSide(r: RequestSummary): string {
  if (r.side === "asker") return !r.recipient || r.recipient.kind === "office" ? "the office" : r.recipient.name;
  return r.askerName;
}

const CHILD = z.string().max(120).nullable().describe("The child's name as the parent said it; null when they have one child here");

export function parentMessageTools(ctx: ParentToolContext, reads: FamilyRequestReads = REAL_FAMILY_REQUEST_READS): AnyRahatTool[] {
  async function me(): Promise<{ me: Me; names: Map<string, string> }> {
    const [who, children] = await Promise.all([reads.me(ctx), ctx.children()]);
    return { me: who, names: new Map(children.map((c) => [c.id, c.name])) };
  }

  const familyMessages: RahatTool<{ open: boolean }> = {
    name: "family_messages",
    does: "read",
    description:
      "The parent's conversations with the school in Messages, about their children here, open ones first, then the newest: each one's id, title, the child, with whom (\"To Ritu Sharma, Class teacher of 4-A\", \"From Ritu Sharma\"), whether it is open, whether it waits on the parent, and when its last message came. open: true for only the open ones.",
    input: z.object({ open: z.boolean().describe("true for only the conversations still open") }),
    async run({ open }) {
      const { me: who, names } = await me();
      const all = await reads.list(ctx, who);
      const rows = open ? all.filter((r) => r.state === "open") : all;
      if (rows.length === 0) return { output: { none: open ? "No open conversations with the school." : "No conversations with the school yet." }, line: "No conversations" };
      const shown = rows.slice(0, FAMILY_MESSAGES_SHOWN);
      const links: PageLink[] = shown.slice(0, LINKS_SHOWN).map((r) => ({ href: conversationHref(r.id), title: `Conversation: ${r.title}` }));
      return {
        output: {
          conversations: shown.map((r) => {
            const child = requestChild(r);
            return {
              id: r.id,
              title: r.title,
              ...(child && names.has(child) ? { child: names.get(child) } : {}),
              withWhom: familyWithWhom(r),
              state: STATE_WORDS[r.state],
              ...(r.state === "open" ? { waitsOnParent: isFamilyTurn(r, ctx.today) } : {}),
              lastMessageAt: r.lastMessageAt,
            };
          }),
          ...(rows.length > FAMILY_MESSAGES_SHOWN ? { olderNotListed: rows.length - FAMILY_MESSAGES_SHOWN } : {}),
        },
        line: `${rows.length} ${rows.length === 1 ? "conversation" : "conversations"}`,
        links,
      };
    },
  };

  const familyConversation: RahatTool<{ id: string }> = {
    name: "family_conversation",
    does: "read",
    description:
      "One of the parent's conversations with the school read through, by the id family_messages gave: its title, the child, with whom, every message in order with who wrote it and when, and whether it is open and waits on the parent.",
    input: z.object({ id: z.guid().describe("The conversation's id, from family_messages") }),
    async run({ id }) {
      const { me: who, names } = await me();
      const found = await reads.conversation(ctx, id, who);
      if (!found || found.request.schoolId !== ctx.schoolId) return { output: { notFound: "No conversation of this parent's at this school has that id." }, line: "No such conversation" };
      const { request: r, messages } = found;
      const child = requestChild(r);
      return {
        output: {
          title: r.title,
          ...(child && names.has(child) ? { child: names.get(child) } : {}),
          withWhom: familyWithWhom(r),
          state: STATE_WORDS[r.state],
          ...(r.state === "open" ? { waitsOnParent: isFamilyTurn(r, ctx.today) } : {}),
          messages: messages.map((m) => ({
            from: m.side === "rahat" ? MESSAGES_WORDS.conversation.rahat : (m.authorName ?? (m.side === "asker" ? r.askerName : (r.recipient?.name ?? "The office"))),
            words: cut(m.body),
            at: m.sentAt,
          })),
        },
        line: `${messages.length} ${messages.length === 1 ? "message" : "messages"}`,
        links: [{ href: conversationHref(r.id), title: `Conversation: ${r.title}` }],
      };
    },
  };

  const messageSchool: RahatTool<{ child: string | null; to: string; body: string }> = {
    name: PARENT_MESSAGE_TOOL,
    does: "draft",
    description: [
      "Proposes a message from the parent to someone at their child's school as a card, with the words written for them. It sends nothing: the parent reads it on the card, edits it if they like, and Approve sends it to that person's Messages.",
      "Look first: before proposing one, look for the answer with your other reads in what the parent may read (the child's attendance, results and remarks, the notices, the calendar, the welcome guide, and kept_answer, when it is offered, for an answer a teacher already gave the other parents). When the answer is there, give it and propose nothing. Propose a message only for what those don't hold, or when the parent wants to tell the school something.",
      "Write it as the parent would: in their voice, first person, short and polite, a question or what they want the school to know, about the child. Add no fact they did not give.",
      'to is whom, in the parent\'s words: the child\'s Class teacher, a subject teacher ("the Hindi teacher"), a teacher\'s name, "the office" or "the principal". When it answers with the people who fit, ask the parent which they mean.',
    ].join(" "),
    input: z.object({
      child: CHILD,
      to: z.string().trim().min(1).max(160).describe('Whom, in the parent\'s words: "Class teacher", "the Hindi teacher", "the office"'),
      body: z.string().trim().min(1).max(REQUEST_LIMITS.body).describe("The message"),
    }),
    async run({ child: asked, to, body }) {
      const found = findChild(await ctx.children(), asked);
      if (!("child" in found)) return found;
      const child = found.child;
      const people = await reads.people(ctx, child.id);
      if (people.length === 0) return { output: { notProposed: `There's nobody at ${child.name}'s school on Rahat to write to yet.` }, line: "Nobody to write to" };
      const picked = pickPerson(people, to, child.name);
      if (picked.kind !== "one") {
        const offered = picked.kind === "several" ? picked.people : people;
        return {
          output: {
            notProposed: picked.kind === "several" ? `More than one person fits "${to}". Ask the parent which.` : `Nobody the parent may write to fits "${to}". These are the people they may write to about ${child.name}.`,
            people: offered.slice(0, PEOPLE_SHOWN).map(personWords),
            ...(offered.length > PEOPLE_SHOWN ? { more: offered.length - PEOPLE_SHOWN } : {}),
          },
          line: picked.kind === "several" ? "Several people fit" : "Nobody fits",
        };
      }
      const person = picked.person;
      if (person.kind === "family") return { output: { notProposed: "A parent writes to the school, not to another family." }, line: "Not the school" };
      const proposal = {
        toKind: person.kind,
        toStaffId: person.kind === "staff" ? person.staffId : null,
        to: person.name,
        toLabel: person.label,
        child: { id: child.id, name: child.name },
        body,
      };
      const checked = ParentMessage.safeParse(proposal);
      if (!checked.success) return { output: { notProposed: "This message could not be put on a card." }, line: "Nothing to propose" };
      return {
        output: { waiting: CARD_WAITING, to: personWords(person) },
        line: `Card waiting: a message to ${personWords(person)}`,
        card: { tool: PARENT_MESSAGE_TOOL, title: parentMessageTitle(checked.data), proposal: checked.data, cannotUndo: true },
      };
    },
  };

  const replyToSchool: RahatTool<{ id: string; body: string }> = {
    name: PARENT_REPLY_TOOL,
    does: "draft",
    description:
      "Proposes the parent's reply on one of their open conversations with the school as a card, by the id family_messages gave, with the words written for them from what they said: in their voice, first person, short and polite; family_conversation first to see what was asked. Add no fact they did not give. It sends nothing: Approve sends it to the school's side.",
    input: z.object({
      id: z.guid().describe("The conversation's id, from family_messages"),
      body: z.string().trim().min(1).max(REQUEST_LIMITS.body).describe("The reply"),
    }),
    async run({ id, body }) {
      const { me: who } = await me();
      const found = await reads.conversation(ctx, id, who);
      if (!found || found.request.schoolId !== ctx.schoolId) return { output: { notProposed: "No conversation of this parent's at this school has that id." }, line: "No such conversation" };
      const r = found.request;
      if (!familyActions(r).reply) return { output: { notProposed: `That conversation is closed (${STATE_WORDS[r.state].toLowerCase()}), so nobody can write on it again.` }, line: "Closed" };
      const checked = ParentReply.safeParse({ requestId: r.id, to: schoolSide(r), title: r.title, body });
      if (!checked.success) return { output: { notProposed: "This reply could not be put on a card." }, line: "Nothing to propose" };
      return {
        output: { waiting: CARD_WAITING, to: checked.data.to },
        line: `Card waiting: a reply to ${checked.data.to}`,
        card: { tool: PARENT_REPLY_TOOL, title: `Reply to ${checked.data.to}`, proposal: checked.data, cannotUndo: true },
      };
    },
  };

  return [familyConversation, familyMessages, messageSchool, replyToSchool];
}
