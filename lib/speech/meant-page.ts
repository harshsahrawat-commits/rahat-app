/**
 * What the model of ./meant.ts is told about the page a teacher speaks on,
 * read here on the server as her, never taken from the browser: the children
 * she can open on that page, what the page is, and who she is by her work.
 * Someone who may not keep that test's marks or write about that child gets
 * nothing, whatever the browser sends (POST /api/speech/meant).
 *
 * The rules are the pages' own: a test's sheet as Marks reads it, open for
 * marks and hers to keep, and a remark's child and classmates as the remark
 * page reads them. Server-only.
 */

import { z } from "zod";
import { readTestPage } from "@/app/[school]/marks/read";
import { readRemarkNames } from "@/app/[school]/remarks/read";
import { testState } from "@/lib/marks/sheet";
import type { StaffActor } from "@/lib/school/staff-actor";
import type { MeantChild, MeantPage } from "./ask-meant";
import { MAX_DOUBTFUL } from "./doubtful-names";
import { meantWith, onMarkSheet, writingAbout, type MeantClaude, type MeantQuestion } from "./meant";

const id = z.guid();
const Asked = z.object({
  school: id,
  page: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("marks"), testId: id }),
    z.object({ kind: z.literal("note"), testId: id, studentId: id }),
    z.object({ kind: z.literal("remark"), studentId: id }),
  ]),
  said: z.string().trim().min(1).max(600),
  doubtful: z.array(z.string().trim().min(1).max(80)).min(1).max(MAX_DOUBTFUL),
});
export type Asked = z.infer<typeof Asked>;

/** The browser's question, or null when it is not one. */
export function readAsked(body: unknown): Asked | null {
  const read = Asked.safeParse(body);
  return read.success ? read.data : null;
}

/** More children than any sheet or Section holds: a page that says so is not asked about. */
const MOST_CHILDREN = 200;

type PageRead = Pick<MeantQuestion, "speaker" | "page" | "noMarkYet"> & { children: MeantChild[] };

/** The page as the teacher may see it, or null when it is not hers to write on. A failed read throws. */
async function readPage(actor: StaffActor, page: MeantPage): Promise<PageRead | null> {
  if (page.kind === "remark") {
    const about = await readRemarkNames(actor, page.studentId);
    if (!about) return null;
    const speaker = about.section === null ? "a teacher" : about.classTeacher ? `the Class teacher of ${about.section}` : `a teacher of ${about.section}`;
    return { ...writingAbout(speaker, "a remark", about.name), children: [...new Set(about.known)].map((name) => ({ id: null, name })) };
  }
  const sheet = await readTestPage(actor, page.testId);
  if (!sheet || !sheet.mine || testState(sheet.test) !== "working") return null;
  const { group, test, rows } = sheet;
  // The whole class, those whose marks someone else enters too (#1672): asked about the listed children alone, the
  // model could only point at one of them. The page offers no mark for a child who isn't listed (./meant-offers.ts).
  // Whether they have a mark isn't known here, so they count as without one: the model takes a child without a mark
  // for the likelier, and must not settle on the listed one for that.
  const everyone = [...rows, ...sheet.leftOut];
  if (page.kind === "marks") {
    return {
      ...onMarkSheet(group.label, test.name),
      children: everyone.map((r) => ({ id: r.studentId, name: r.name })),
      noMarkYet: [...rows.flatMap((r, i) => (r.mark.kind === "none" ? [i] : [])), ...sheet.leftOut.map((_, i) => rows.length + i)],
    };
  }
  const child = rows.find((r) => r.studentId === page.studentId);
  if (!child) return null;
  return {
    ...writingAbout(`a teacher of ${group.label}`, `a note beside the mark in ${test.name}`, child.name),
    children: [...new Set(everyone.map((r) => r.name))].map((name) => ({ id: null, name })),
  };
}

/**
 * The children to offer for each doubtful word, or null when the page is not
 * hers to write on. Throws when a read or the model fails.
 */
export async function whoWasMeant(actor: StaffActor, asked: Pick<Asked, "page" | "said" | "doubtful">, client?: MeantClaude): Promise<MeantChild[][] | null> {
  const page = await readPage(actor, asked.page);
  if (!page) return null;
  const { children, ...rest } = page;
  if (children.length > MOST_CHILDREN) return asked.doubtful.map(() => []);
  const { meant } = await meantWith({ ...rest, said: asked.said, doubtful: asked.doubtful, children: children.map((c) => c.name) }, client ? { client } : {});
  return meant.map((places) => places.map((i) => children[i]!));
}
