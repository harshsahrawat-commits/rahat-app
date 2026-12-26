/**
 * The admin's School set-up for the school's staff and post titles (the
 * Rahat bar, pull request 13, part 1's last piece; docs/staff-kinds.md): a
 * read of who is on the staff, with each person's kind of account, post
 * title and dates, and cards for the Staff page's own steps: a person added,
 * changed, signed out everywhere or removed; a post title added, renamed,
 * no longer used, used again or removed.
 *
 * "Add Ravi Kumar as a teacher, ravi@school.in, PGT" proposes the card "Add
 * Ravi Kumar to the staff", which changes nothing until the admin presses
 * Approve (lib/agent/changes/setup-staff.ts and ./setup-staff-run.ts there).
 * Approving it creates their sign-in and emails them, so that card says
 * before the tap that it can't be undone.
 *
 * School set-up is the admin's, as its pages are: anyone else is told so
 * plainly. Every read and every change runs under the admin's own sign-in.
 * Who teaches what, Class teachers, kinds of account and abilities come with
 * part 2.
 *
 * The reads are handed in, so the tests run without a database.
 */

import { z } from "zod";
import { readAllStaff } from "@/app/[school]/admin/staff/read";
import { EMAIL_REGEX } from "@/lib/contact";
import { formatDate } from "@/lib/dates";
import { isBusKind } from "@/lib/school/bus-kinds";
import { cleanName } from "@/lib/school/validate";
import { readData } from "@/lib/supabase/read-guard";
import { listed } from "../changes/setup-lists";
import {
  ADD_STAFF_TOOL,
  ADD_TITLE_TOOL,
  EDIT_STAFF_TOOL,
  REMOVE_STAFF_TOOL,
  REMOVE_TITLE_TOOL,
  RENAME_TITLE_TOOL,
  RESTORE_TITLE_TOOL,
  SETUP_STAFF_TITLES,
  SIGN_OUT_TOOL,
  StaffAdd,
  StaffEdit,
  StaffRef,
  STOP_TITLE_TOOL,
  TitleAdd,
  TitleRef,
  TitleRename,
} from "../changes/setup-staff";
import type { StaffToolContext } from "./context";
import { card, not, notTheAdmin, squash } from "./setup";
import type { AnyRahatTool, RahatTool, ToolOutcome } from "./shape";

export type SetupPerson = {
  id: string;
  name: string;
  email: string | null;
  kindId: string | null;
  designationId: string | null;
  joinedOn: string | null;
  leftOn: string | null;
  hasSignIn: boolean;
};
export type SetupKind = {
  id: string;
  name: string;
  status: string;
  noSignIn: boolean;
  /** Driver and Marshal: they sign in to their own bus only, and may be added before the school has their email. */
  ownBus?: true;
};
export type SetupTitle = { id: string; name: string; kindId: string | null; archived: boolean };

export type SetupStaffReads = {
  /** Everyone on the school's staff, by name. */
  staff(ctx: StaffToolContext): Promise<SetupPerson[]>;
  /** The school's kinds of account. */
  kinds(ctx: StaffToolContext): Promise<SetupKind[]>;
  /** The school's post titles, used or not. */
  titles(ctx: StaffToolContext): Promise<SetupTitle[]>;
};

export const REAL_SETUP_STAFF_READS: SetupStaffReads = {
  async staff(ctx) {
    // As the Staff page reads them, page by page.
    return (await readAllStaff(ctx.db, ctx.schoolId)).map((p) => ({
      id: p.id,
      name: p.full_name ?? "",
      email: p.email,
      kindId: p.kind_id,
      designationId: p.designation_id,
      joinedOn: p.joined_on,
      leftOn: p.left_on,
      hasSignIn: p.user_id !== null || p.bus_user_id !== null,
    }));
  },
  async kinds(ctx) {
    const rows = readData(await ctx.db.from("staff_kinds").select("id, name, status, no_sign_in, built_in_key").eq("school_id", ctx.schoolId).order("name")) ?? [];
    return rows.map((k) => ({ id: k.id, name: k.name, status: k.status, noSignIn: k.no_sign_in, ...(isBusKind(k.built_in_key) ? { ownBus: true as const } : {}) }));
  },
  async titles(ctx) {
    const rows = readData(await ctx.db.from("staff_designations").select("id, name, kind_id, archived_at").eq("school_id", ctx.schoolId).order("sort_order").order("name")) ?? [];
    return rows.map((t) => ({ id: t.id, name: t.name, kindId: t.kind_id, archived: t.archived_at !== null }));
  },
};

/** More than a list in a chat can hold: past this, the read gives a count and asks for a name. */
const MOST_LISTED = 150;
/** A day, "none" to clear it, or null to leave it as it is. */
const DAY = z.union([z.iso.date(), z.literal("none")]).nullable();
/** The day asked for: "none" clears it, null keeps what there is. */
const dayAsked = (asked: string | null, now: string | null) => (asked === "none" ? null : (asked ?? now));
const PERSON = z.string().trim().min(1).max(80);
const TITLE = z.string().trim().min(1).max(40);

export function setupStaffTools(ctx: StaffToolContext, reads: SetupStaffReads = REAL_SETUP_STAFF_READS): AnyRahatTool[] {
  const named = <T extends { name: string }>(all: readonly T[], asked: string) => {
    const key = squash(asked);
    const exact = all.filter((x) => squash(x.name) === key);
    return exact.length === 1 ? exact[0]! : null;
  };
  const whichPerson = (all: readonly SetupPerson[], asked: string | null): SetupPerson | ToolOutcome => {
    if (!asked) return not("Ask the admin who.", "Who?");
    const found = named(all, asked);
    if (found) return found;
    const key = squash(asked);
    const like = all.filter((p) => squash(p.name).includes(key)).map((p) => p.name);
    return { output: { notFound: `No one on the staff is called exactly "${asked}".`, ...(like.length > 0 ? { closest: like.slice(0, 10) } : {}) }, line: "Who?" };
  };
  const kindName = (kinds: readonly SetupKind[], id: string | null) => kinds.find((k) => k.id === id)?.name ?? "none";
  const titleName = (titles: readonly SetupTitle[], id: string | null) => (id ? (titles.find((t) => t.id === id)?.name ?? null) : null);

  const schoolStaff: RahatTool<{ person: string | null }> = {
    name: "school_staff",
    does: "read",
    description:
      "The school's staff as School set-up holds them: each person's kind of account, post title, the day they joined and the day they left, and whether they have a sign-in; the school's kinds of account; and its post titles, with those no longer used. With person, that one person's details and email. Only for the school's admin.",
    input: z.object({ person: PERSON.nullable().describe("A person's full name, or null for everyone") }),
    async run({ person }) {
      const no = notTheAdmin(ctx);
      if (no) return no;
      const [staff, kinds, titles] = await Promise.all([reads.staff(ctx), reads.kinds(ctx), reads.titles(ctx)]);
      const shown = (p: SetupPerson) => ({
        name: p.name,
        kind: kindName(kinds, p.kindId),
        postTitle: titleName(titles, p.designationId) ?? "none",
        ...(p.joinedOn ? { joined: formatDate(p.joinedOn) } : {}),
        ...(p.leftOn ? { left: formatDate(p.leftOn) } : {}),
        ...(p.hasSignIn ? {} : { noSignIn: true }),
      });
      if (person) {
        const p = whichPerson(staff, person);
        if (!("id" in p)) return p;
        return { output: { ...shown(p), ...(p.email ? { email: p.email } : {}) }, line: p.name };
      }
      return {
        output: {
          ...(staff.length <= MOST_LISTED ? { staff: staff.map(shown) } : { staffCount: staff.length, tooManyToList: "Ask about a person by name." }),
          kindsOfAccount: kinds.filter((k) => k.status !== "retired").map((k) => (k.ownBus ? `${k.name} (signs in to their own bus only)` : k.noSignIn ? `${k.name} (no sign-in)` : k.name)),
          postTitles: titles.map((t) => (t.archived ? `${t.name} (no longer used)` : t.name)),
        },
        line: `${staff.length} staff`,
      };
    },
  };

  type StaffAsk = {
    do: "add" | "edit" | "sign_out" | "remove";
    person: string | null;
    name: string | null;
    email: string | null;
    kind: string | null;
    postTitle: string | null;
    joinedOn: string | null;
    leftOn: string | null;
  };

  const changeStaff: RahatTool<StaffAsk> = {
    name: "change_staff",
    does: "draft",
    description: [
      "Proposes, as a card, one of the Staff page's steps: add a member of staff (name, kind of account, the email their sign-in uses unless their kind has no sign-in or they are a driver or marshal, whose email can come later, and their post title and joining day if given), change a person's name, kind of account, post title, joining day or leaving day (the day they left; after it they can no longer sign in, and their teaching, responsibilities and places in departments end on it), sign a person out of every device, or remove a person added by mistake.",
      'person is the existing person\'s full name, for edit, sign_out and remove. kind and postTitle are the school\'s own names for them; postTitle "none" takes a title away, and joinedOn or leftOn "none" clears that day (leftOn "none" for someone who has come back). For edit, give only what changes; null leaves a detail as it is. Approving an add creates their sign-in and emails them, so it can\'t be undone; signing out and removing can\'t be undone either; a change can, except a leaving day set or brought forward, because the teaching, responsibilities and places in departments it ended do not come back. Only for the school\'s admin.',
    ].join(" "),
    input: z.object({
      do: z.enum(["add", "edit", "sign_out", "remove"]),
      person: PERSON.nullable(),
      name: PERSON.nullable(),
      email: z.string().trim().min(3).max(254).nullable(),
      kind: z.string().trim().min(1).max(40).nullable(),
      postTitle: TITLE.nullable(),
      joinedOn: DAY.describe('YYYY-MM-DD, "none" to clear it, or null'),
      leftOn: DAY.describe('YYYY-MM-DD, "none" to clear it, or null'),
    }),
    async run(a) {
      const no = notTheAdmin(ctx);
      if (no) return no;
      const [staff, kinds, titles] = await Promise.all([reads.staff(ctx), reads.kinds(ctx), reads.titles(ctx)]);
      const usable = kinds.filter((k) => k.status === "active");
      const kindAsked = (asked: string): SetupKind | ToolOutcome => {
        const k = named(usable, asked);
        return k ?? { output: { notFound: `No kind of account called "${asked}".`, kindsOfAccount: usable.map((x) => x.name) }, line: "Which kind?" };
      };
      /** The title asked for, if it goes with the kind; undefined for none; or why not. */
      const titleAsked = (asked: string, kind: SetupKind): SetupTitle | null | ToolOutcome => {
        if (squash(asked) === "none") return null;
        const t = named(titles, asked);
        if (!t) return { output: { notFound: `No post title called "${asked}".`, postTitles: titles.filter((x) => !x.archived).map((x) => x.name) }, line: "Which post title?" };
        if (t.kindId && t.kindId !== kind.id) return not(`${t.name} belongs to the ${kindName(kinds, t.kindId)} kind of account: choose one of ${kind.name}'s titles, or none.`, "Title of another kind");
        return t;
      };

      if (a.do === "add") {
        if (!a.name || !a.kind) return not(`Ask the admin for the person's full name and kind of account (${listed(usable.map((k) => k.name))}).`, "Name and kind?");
        const k = kindAsked(a.kind);
        if ("output" in k) return k;
        if (!k.noSignIn && !a.email) return not(`Ask the admin for ${a.name}'s email: their six-digit sign-in code is sent there.`, "Which email?");
        // A driver's or a marshal's email opens their own bus; without one they are added now and sign in later.
        const email = k.noSignIn && !k.ownBus ? null : (a.email?.toLowerCase() ?? null);
        if (email && !EMAIL_REGEX.test(email)) return not(`${a.email} doesn't look like an email address: ask the admin again.`, "Email not right");
        if (email && staff.some((p) => p.email?.toLowerCase() === email)) return not(`Someone on the staff already signs in with ${email}.`, "Already staff");
        let title: SetupTitle | null = null;
        if (a.postTitle) {
          const t = titleAsked(a.postTitle, k);
          if (t && "output" in t) return t;
          if (t?.archived) return not(`${t.name} is no longer used: use it again first, or choose another.`, "Title not used");
          title = t;
        }
        const p = StaffAdd.safeParse({ name: cleanName(a.name), email, kindId: k.id, kind: k.name, noSignIn: email === null, ...(k.ownBus ? { ownBus: true } : {}), designationId: title?.id ?? null, designation: title?.name ?? null, joinedOn: dayAsked(a.joinedOn, null) });
        if (!p.success) return not("This person could not be put on a card.", "Nothing to propose");
        return card(ADD_STAFF_TOOL, SETUP_STAFF_TITLES.addStaff(p.data.name), p.data, email !== null, `add ${p.data.name}`);
      }

      const who = whichPerson(staff, a.person);
      if (!("id" in who)) return who;

      if (a.do === "edit") {
        const kindNow = kinds.find((k) => k.id === who.kindId);
        if (!kindNow) return not(`${who.name} has no kind of account Rahat can read: change them on the Staff page.`, "No kind");
        let k: SetupKind = kindNow;
        if (a.kind) {
          const asked = kindAsked(a.kind);
          if ("output" in asked) return asked;
          // A driver who signs in to his bus would lose that as Support, and an Undo could not give it back.
          const losesBus = who.hasSignIn && (asked.ownBus ?? false) !== (kindNow.ownBus ?? false);
          if (asked.noSignIn !== kindNow.noSignIn || losesBus) return not(`A kind with a sign-in and one without can't be swapped here: change ${who.name}'s kind on their page.`, "Sign-in differs");
          k = asked;
        }
        let designationId = who.designationId;
        if (a.postTitle) {
          const t = titleAsked(a.postTitle, k);
          if (t && "output" in t) return t;
          if (t?.archived && t.id !== who.designationId) return not(`${t.name} is no longer used: use it again first, or choose another.`, "Title not used");
          designationId = t?.id ?? null;
        } else if (designationId) {
          // A title of the old kind doesn't go with the new one.
          const t = titles.find((x) => x.id === designationId);
          if (t?.kindId && t.kindId !== k.id) return not(`${who.name}'s post title, ${t.name}, belongs to ${kindNow.name}: ask the admin for one of ${k.name}'s titles, or none.`, "Title of another kind");
        }
        const before = { name: who.name, kindId: kindNow.id, kind: kindNow.name, designationId: who.designationId, designation: titleName(titles, who.designationId), joinedOn: who.joinedOn, leftOn: who.leftOn };
        const p = StaffEdit.safeParse({
          staffId: who.id,
          before,
          name: a.name ? cleanName(a.name) : who.name,
          kindId: k.id,
          kind: k.name,
          designationId,
          designation: titleName(titles, designationId),
          joinedOn: dayAsked(a.joinedOn, who.joinedOn),
          leftOn: dayAsked(a.leftOn, who.leftOn),
        });
        if (!p.success) return not(`That leaves ${who.name} as they are, or leaving before they joined.`, "Nothing to change");
        return card(EDIT_STAFF_TOOL, SETUP_STAFF_TITLES.editStaff(who.name), p.data, false, `change ${who.name}`);
      }

      const ref = StaffRef.parse({ staffId: who.id, name: who.name });
      if (a.do === "sign_out") {
        if (!who.hasSignIn) return not(`${who.name} has no sign-in, so there is nothing to sign out of.`, "No sign-in");
        return card(SIGN_OUT_TOOL, SETUP_STAFF_TITLES.signOut(who.name), ref, true, `sign ${who.name} out everywhere`);
      }
      return card(REMOVE_STAFF_TOOL, SETUP_STAFF_TITLES.removeStaff(who.name), ref, true, `remove ${who.name}`);
    },
  };

  type TitleAsk = { do: "add" | "rename" | "stop" | "restore" | "remove"; title: string | null; name: string | null };

  const changeTitle: RahatTool<TitleAsk> = {
    name: "change_post_title",
    does: "draft",
    description:
      "Proposes, as a card, one of the Staff page's steps on the school's post titles (PGT, Librarian, Driver): add one (name), rename one, stop using one (those who hold it keep it), use one again, or remove one nobody holds. title is the existing title, for rename, stop, restore and remove. It changes nothing until the admin presses Approve; a removal cannot be undone, the rest can. Only for the school's admin.",
    input: z.object({ do: z.enum(["add", "rename", "stop", "restore", "remove"]), title: TITLE.nullable(), name: TITLE.nullable() }),
    async run(a) {
      const no = notTheAdmin(ctx);
      if (no) return no;
      const titles = await reads.titles(ctx);
      if (a.do === "add") {
        if (!a.name) return not("Ask the admin for the post title.", "Which title?");
        const twin = named(titles, a.name);
        if (twin) return not(`The school already has the post title ${twin.name}${twin.archived ? ", no longer used: use it again instead" : ""}.`, "Already there");
        const p = TitleAdd.safeParse({ name: cleanName(a.name) });
        if (!p.success) return not("This could not be put on a card.", "Nothing to propose");
        return card(ADD_TITLE_TOOL, SETUP_STAFF_TITLES.addTitle(p.data.name), p.data, false, `add ${p.data.name}`);
      }
      const t = a.title ? named(titles, a.title) : null;
      if (!t) return { output: { notFound: a.title ? `No post title called "${a.title}".` : "Ask the admin which post title.", postTitles: titles.map((x) => x.name) }, line: "Which title?" };
      const ref = TitleRef.parse({ designationId: t.id, name: t.name });
      if (a.do === "rename") {
        if (!a.name) return not(`Ask the admin what ${t.name} is called now.`, "New name?");
        const twin = titles.find((x) => x.id !== t.id && squash(x.name) === squash(a.name!));
        if (twin) return not(`The school already has the post title ${twin.name}.`, "Already there");
        const p = TitleRename.safeParse({ designationId: t.id, before: t.name, name: cleanName(a.name) });
        if (!p.success) return not(`That leaves ${t.name} as it is.`, "Nothing to change");
        return card(RENAME_TITLE_TOOL, SETUP_STAFF_TITLES.renameTitle(t.name), p.data, false, `rename ${t.name}`);
      }
      if (a.do === "stop") {
        if (t.archived) return not(`${t.name} is no longer used already.`, "Already stopped");
        return card(STOP_TITLE_TOOL, SETUP_STAFF_TITLES.stopTitle(t.name), ref, false, `stop using ${t.name}`);
      }
      if (a.do === "restore") {
        if (!t.archived) return not(`${t.name} is in use already.`, "Already used");
        return card(RESTORE_TITLE_TOOL, SETUP_STAFF_TITLES.restoreTitle(t.name), ref, false, `use ${t.name} again`);
      }
      const holders = (await reads.staff(ctx)).filter((p) => p.designationId === t.id);
      if (holders.length > 0) return not(`${listed(holders.map((p) => p.name), 5)} ${holders.length === 1 ? "holds" : "hold"} ${t.name}: change theirs first, or stop using it instead.`, "Someone holds it");
      return card(REMOVE_TITLE_TOOL, SETUP_STAFF_TITLES.removeTitle(t.name), ref, true, `remove ${t.name}`);
    },
  };

  return [changeTitle, changeStaff, schoolStaff];
}
