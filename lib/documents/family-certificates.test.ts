import { describe, expect, it } from "vitest";
import { certificateAnswerItems, checkCertificateAsk, FAMILY_CERTIFICATE_WORDS as W, requestStateWords, toFamilyCertificateRequests, type FamilyCertificateRequest } from "./family-certificates";

/**
 * A certificate a family asks for, on the parent's page (the office plan of
 * 30 November 2026, A3, check 1): Mr Khan asks for Zoya's bonafide
 * certificate for her passport, and hears what became of it.
 */

const ZOYA = { id: "zoya", fullName: "Zoya Khan" };
const TODAY = "2026-12-07";

function asked(over: Partial<FamilyCertificateRequest> = {}): FamilyCertificateRequest {
  return {
    id: "c1",
    certificate: "Bonafide certificate",
    purpose: "her passport",
    askedByName: "Imran Khan",
    askedAt: "2026-12-04T05:00:00Z",
    beingMade: false,
    takenBackAt: null,
    closedAt: null,
    outcome: null,
    reply: null,
    issuedNumber: null,
    ...over,
  };
}
const answered = (over: Partial<FamilyCertificateRequest>) => asked({ closedAt: "2026-12-07T05:00:00Z", ...over });

describe("what a parent asks for", () => {
  it("is a certificate and what it is for, spaces tidied", () => {
    expect(checkCertificateAsk({ certificate: " Bonafide   certificate ", purpose: " her  passport " })).toEqual({ ok: true, ask: { certificate: "Bonafide certificate", purpose: "her passport" } });
  });

  it("needs both, a name of at most 100 characters and a purpose of at most 200", () => {
    expect(checkCertificateAsk({ certificate: "  ", purpose: "her passport" })).toEqual({ ok: false, problem: "name" });
    expect(checkCertificateAsk({ certificate: "x".repeat(101), purpose: "her passport" })).toEqual({ ok: false, problem: "name" });
    expect(checkCertificateAsk({ certificate: "x".repeat(100), purpose: "y".repeat(200) }).ok).toBe(true);
    expect(checkCertificateAsk({ certificate: "Bonafide certificate", purpose: "y".repeat(201) })).toEqual({ ok: false, problem: "purpose" });
    expect(checkCertificateAsk({ certificate: "Bonafide certificate", purpose: null })).toEqual({ ok: false, problem: "purpose" });
  });

  it("is never a transfer certificate, which starts from Leaving the school", () => {
    for (const certificate of ["Transfer certificate", "TC", "School leaving certificate"]) {
      expect(checkCertificateAsk({ certificate, purpose: "a new school" })).toEqual({ ok: false, problem: "transfer" });
    }
  });
});

describe("where a request has got to", () => {
  it("shows the requests the school has still to answer first, then the rest, each newest first", () => {
    const row = (id: string, over: { taken_back_at?: string; closed_at?: string; outcome?: string } = {}) =>
      ({ id, certificate: id, purpose: "her passport", asked_by_name: "Imran Khan", asked_at: "2026-12-04T05:00:00Z", being_made: false, taken_back_at: null, closed_at: null, outcome: null, reply: null, issued_number: null, ...over }) as Parameters<typeof toFamilyCertificateRequests>[0][number];
    const rows = [row("taken back", { taken_back_at: "2026-12-07T05:00:00Z" }), row("open, newer"), row("declined", { closed_at: "2026-12-06T05:00:00Z", outcome: "declined" }), row("open, older")];
    expect(toFamilyCertificateRequests(rows).map((r) => r.id)).toEqual(["open, newer", "open, older", "taken back", "declined"]);
  });

  it("says in one sentence whether the office has it, is making it, or how it ended", () => {
    expect(requestStateWords(asked())).toBe("The school office has your request.");
    expect(requestStateWords(asked({ beingMade: true }))).toBe("The school is making it.");
    expect(requestStateWords(answered({ outcome: "issued", issuedNumber: "DPS/CT/2026-27/0001" }))).toBe("Issued as DPS/CT/2026-27/0001. It is under Documents.");
    expect(requestStateWords(answered({ outcome: "issued" }))).toBe("Issued on 7 December 2026. Ask the school office for your copy.");
    expect(requestStateWords(answered({ outcome: "given" }))).toBe("Given on paper on 7 December 2026.");
    expect(requestStateWords(answered({ outcome: "declined", reply: "x" }))).toBe("The school declined it on 7 December 2026.");
    expect(requestStateWords(asked({ takenBackAt: "2026-12-05T05:00:00Z" }))).toBe("Taken back on 5 December 2026.");
  });
});

describe("a certificate the school corrected", () => {
  // Part 60's review of #1829: the page gave the correction of 12 December the first one's date.
  it("is named by its new number without a day, since the request closed when the first one was issued on 7 December", () => {
    const words = requestStateWords(answered({ outcome: "issued", issuedNumber: "DPS/CT/2026-27/0002" }));
    expect(words).toBe("Issued as DPS/CT/2026-27/0002. It is under Documents.");
    expect(words).not.toContain("December");
  });
});

describe("the school's answer in the parent's For your information", () => {
  it("says a certificate was declined, with the school's reason, and opens the request", () => {
    expect(certificateAnswerItems(ZOYA, [answered({ outcome: "declined", reply: "Please bring her birth certificate first." })], TODAY)).toEqual([
      {
        key: "certificate-answer:c1",
        what: "The school declined a certificate for Zoya Khan: Bonafide certificate",
        detail: "Reason: Please bring her birth certificate first.",
        arrivedAt: "2026-12-07T05:00:00Z",
        href: "/parent/children/zoya#certificates",
        action: "Open request",
      },
    ]);
  });

  it("says one was given on paper, or issued without being shown in Rahat", () => {
    expect(certificateAnswerItems(ZOYA, [answered({ outcome: "given" })], TODAY)[0]).toMatchObject({ what: "The school gave Zoya Khan's certificate on paper: Bonafide certificate", detail: null });
    expect(certificateAnswerItems(ZOYA, [answered({ outcome: "issued" })], TODAY)[0]).toMatchObject({ detail: W.item.ask });
  });

  it("adds nothing for one the family already has under Documents, one still open, one taken back, or an answer over 30 days old", () => {
    const list = [answered({ outcome: "issued", issuedNumber: "DPS/CT/2026-27/0001" }), asked(), asked({ takenBackAt: "2026-12-05T05:00:00Z" }), answered({ outcome: "given", closedAt: "2026-11-07T05:00:00Z" })];
    expect(certificateAnswerItems(ZOYA, list, TODAY)).toEqual([]);
    expect(certificateAnswerItems(ZOYA, [answered({ outcome: "given", closedAt: "2026-11-08T05:00:00Z" })], TODAY)).toHaveLength(1);
  });
});
