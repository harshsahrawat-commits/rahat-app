import { describe, expect, it, vi } from "vitest";
import { createStandInCopy } from "@/lib/memory/stand-in-copy.mjs";
import { MAX_RELATED, MAX_SENDS, caseDocuments, fingerprint, relatedFor, syncCaseCopy } from "./case-copy";
import type { NightCase } from "./night";

// The onboarding case's copy in Supermemory (A7): the documents a case
// becomes, keeping the copy exactly the case, and the night's search, all
// over the in-process stand-in of memory's copy.

const CASE = "11111111-1111-1111-1111-111111111111";
const SCHOOL = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const SPACE = `school-${SCHOOL}-onboarding`;
const SHARMA = "33333333-3333-3333-3333-333333333333";

function night(over: Partial<NightCase> = {}): NightCase {
  return {
    schoolName: "Greenfield",
    nightOf: "2026-11-25",
    people: [{ id: SHARMA, name: "Mrs Sharma", role: "Class teacher", stopped: false }],
    sources: [
      { id: "s-hand", kind: "document", personId: null, receivedAt: "2026-11-23", title: "Staff handbook", text: null, repliesTo: [], isNew: false },
      { id: "s-reply", kind: "email_answer", personId: SHARMA, receivedAt: "2026-11-25", title: "Re: questions", text: "Leave forms go to the vice principal.", repliesTo: ["q-1"], isNew: true },
      { id: "s-note", kind: "owner_note", personId: null, receivedAt: "2026-11-24", title: null, text: "The office keeps a leave register.", repliesTo: [], isNew: false },
    ],
    findings: [
      { id: "f-1", sourceId: "s-hand", sentence: "Leave needs the principal's sign-off.", kind: "written_policy", page: 3, outcome: "fits", place: "leave", sameAs: null },
      { id: "f-2", sourceId: "s-reply", sentence: "Leave forms go to the vice principal.", kind: "practice", page: null, outcome: null, place: null, sameAs: null },
    ],
    questions: [{ id: "q-1", personId: SHARMA, text: "Where do leave forms go?", state: "answered", askedOn: "2026-11-24" }],
    contradictions: [],
    ...over,
  };
}

describe("caseDocuments", () => {
  it("makes one document per answer, note, finding and question, oldest first, with ids and roles but no name in the metadata", () => {
    const docs = caseDocuments(night(), CASE);
    expect(docs.map((d) => d.id)).toEqual(["f-1", "s-note", "q-1", "s-reply", "f-2"]);
    const reply = docs.find((d) => d.id === "s-reply")!;
    expect(reply).toMatchObject({ content: "Leave forms go to the vice principal.", date: "2026-11-25" });
    expect(reply.metadata).toEqual({
      rahat_table: "case_sources",
      entry_id: "s-reply",
      case_id: CASE,
      source_kind: "email_answer",
      person_id: SHARMA,
      role: "Class teacher",
      fingerprint: expect.stringMatching(/^[0-9a-f]{16}$/),
    });
    // A document has no words of its own; a finding of it carries no person.
    expect(docs.find((d) => d.id === "s-hand")).toBeUndefined();
    expect(docs.find((d) => d.id === "f-1")!.metadata).toMatchObject({ rahat_table: "case_findings", source_id: "s-hand", source_kind: "document", finding_kind: "written_policy" });
    expect(docs.find((d) => d.id === "f-1")!.metadata).not.toHaveProperty("person_id");
    for (const d of docs) expect(JSON.stringify(d.metadata)).not.toContain("Sharma");
  });
});

describe("fingerprint", () => {
  it("changes with the words or the metadata, never with the date, so a waiting question is not sent again each night", () => {
    const q = (nightOf: string) => caseDocuments(night({ nightOf, questions: [{ id: "q-2", personId: SHARMA, text: "Who signs?", state: "waiting", askedOn: null }] }), CASE).find((d) => d.id === "q-2")!;
    expect(q("2026-11-25").date).not.toBe(q("2026-11-26").date);
    expect(q("2026-11-25").metadata.fingerprint).toBe(q("2026-11-26").metadata.fingerprint);
    const base = { rahat_table: "case_findings", finding_kind: "practice" };
    expect(fingerprint("A", base)).not.toBe(fingerprint("B", base));
    expect(fingerprint("A", base)).not.toBe(fingerprint("A", { ...base, finding_kind: "written_policy" }));
    expect(fingerprint("A", base)).toBe(fingerprint("A", { finding_kind: "practice", rahat_table: "case_findings", fingerprint: "old" }));
  });
});

describe("syncCaseCopy", () => {
  it("sends what is missing, sends again in place what was corrected, and removes what the case no longer holds", async () => {
    const copy = createStandInCopy();
    expect(await syncCaseCopy(copy, SCHOOL, caseDocuments(night(), CASE))).toEqual({ ok: true, sent: 5, replaced: 0, removed: 0, left: 0 });
    // Nothing changed: nothing is sent.
    expect(await syncCaseCopy(copy, SCHOOL, caseDocuments(night(), CASE))).toEqual({ ok: true, sent: 0, replaced: 0, removed: 0, left: 0 });

    // The team corrected a finding and struck the note.
    const later = night({
      findings: [night().findings[0]!, { ...night().findings[1]!, sentence: "Leave forms go to the vice principal by 9." }],
      sources: night().sources.filter((s) => s.id !== "s-note"),
    });
    expect(await syncCaseCopy(copy, SCHOOL, caseDocuments(later, CASE))).toEqual({ ok: true, sent: 0, replaced: 1, removed: 1, left: 0 });
    const space = copy.namespaces.get(SPACE)!;
    expect(space.get("f-2")!.content).toBe("Leave forms go to the vice principal by 9.");
    expect(space.has("s-note")).toBe(false);
  });

  it("fills an emptied namespace again from the rows: the sync is the rebuild", async () => {
    const copy = createStandInCopy();
    await syncCaseCopy(copy, SCHOOL, caseDocuments(night(), CASE));
    await copy.removeNamespace(SPACE);
    expect(await syncCaseCopy(copy, SCHOOL, caseDocuments(night(), CASE))).toMatchObject({ ok: true, sent: 5 });
    expect(copy.namespaces.get(SPACE)!.size).toBe(5);
  });

  it("removes a document Rahat did not make, or a second copy of a row", async () => {
    const copy = createStandInCopy();
    await copy.send(SPACE, { id: "stray", content: "x", date: "2026-11-01", metadata: {}, context: "" });
    const out = await syncCaseCopy(copy, SCHOOL, caseDocuments(night(), CASE));
    expect(out).toMatchObject({ sent: 5, removed: 1 });
    expect(copy.namespaces.get(SPACE)!.has("stray")).toBe(false);
  });

  it("does nothing with no copy, or when the namespace cannot be listed, and counts failed sends as left for the next call", async () => {
    expect(await syncCaseCopy(null, SCHOOL, caseDocuments(night(), CASE))).toEqual({ ok: false, sent: 0, replaced: 0, removed: 0, left: 0 });
    const copy = createStandInCopy();
    copy.failing = true;
    expect((await syncCaseCopy(copy, SCHOOL, caseDocuments(night(), CASE))).ok).toBe(false);
    copy.failing = false;
    const send = vi.spyOn(copy, "send").mockResolvedValue({ ok: false, reason: "down" });
    expect(await syncCaseCopy(copy, SCHOOL, caseDocuments(night(), CASE))).toMatchObject({ ok: true, sent: 0, left: 5 });
    send.mockRestore();
  });

  it("starts no send after its deadline, and at most MAX_SENDS in one call", async () => {
    const copy = createStandInCopy();
    expect(await syncCaseCopy(copy, SCHOOL, caseDocuments(night(), CASE), Date.now() - 1)).toMatchObject({ ok: true, sent: 0, left: 5 });
    const many = Array.from({ length: MAX_SENDS + 7 }, (_, i) => ({ id: `f-${i}`, content: `line ${i}`, date: "2026-11-25", metadata: { entry_id: `f-${i}`, fingerprint: `${i}` }, context: "" }));
    expect(await syncCaseCopy(copy, SCHOOL, many)).toMatchObject({ sent: MAX_SENDS, left: 7 });
    expect(await syncCaseCopy(copy, SCHOOL, many)).toMatchObject({ sent: 7, left: 0 });
  });
});

describe("relatedFor", () => {
  it("gives each new source the rows of other sources a search found near it, never its own or what the case does not hold", async () => {
    const copy = createStandInCopy();
    await syncCaseCopy(copy, SCHOOL, caseDocuments(night(), CASE));
    // A document from another case that slipped into the namespace is never a hint.
    await copy.send(SPACE, { id: "elsewhere", content: "Leave forms go to the vice principal.", date: "2026-11-25", metadata: { entry_id: "elsewhere" }, context: "" });
    const out = await relatedFor(copy, SCHOOL, night());
    const reply = out.sources.find((s) => s.id === "s-reply")!;
    expect(reply.related).toEqual(expect.arrayContaining(["f-1", "s-note"]));
    // Its own finding, the question it answers and the stranger are left out.
    expect(reply.related).not.toContain("f-2");
    expect(reply.related).not.toContain("q-1");
    expect(reply.related).not.toContain("elsewhere");
    expect(reply.related!.length).toBeLessThanOrEqual(MAX_RELATED);
    // Only new sources are searched for.
    expect(out.sources.find((s) => s.id === "s-note")!.related).toBeUndefined();
  });

  it("searches a new document by the sentences of its findings", async () => {
    const copy = createStandInCopy();
    const n = night({ sources: night().sources.map((s) => ({ ...s, isNew: s.id === "s-hand" })) });
    await syncCaseCopy(copy, SCHOOL, caseDocuments(n, CASE));
    const search = vi.spyOn(copy, "search");
    const out = await relatedFor(copy, SCHOOL, n);
    expect(search).toHaveBeenCalledWith(SPACE, "Leave needs the principal's sign-off.", { limit: MAX_RELATED * 3 });
    expect(out.sources.find((s) => s.id === "s-hand")!.related).toEqual(expect.arrayContaining(["s-reply", "f-2"]));
  });

  it("leaves the night as it was with no copy, a failed search, or no time left", async () => {
    const n = night();
    expect(await relatedFor(null, SCHOOL, n)).toBe(n);
    const copy = createStandInCopy();
    await syncCaseCopy(copy, SCHOOL, caseDocuments(n, CASE));
    expect(await relatedFor(copy, SCHOOL, n, Date.now() - 1)).toBe(n);
    copy.failing = true;
    expect(await relatedFor(copy, SCHOOL, n)).toBe(n);
  });
});
