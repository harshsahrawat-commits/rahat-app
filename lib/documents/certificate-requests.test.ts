import { describe, expect, it } from "vitest";
import { REQUEST_NOTE_MAX } from "@/lib/documents/words";
import { CERTIFICATE_NAME_CASES } from "@/lib/test-utils/certificate-name-cases";
import type { SchoolFormat } from "./layouts";
import { certificateNamed, certificateRequestItem, certificatesToMake, issueNoteFor, officeActsOn, type OfficeCertificateRequest } from "./certificate-requests";

/**
 * A certificate a family asks for, on the office's screens (the office plan
 * of 30 November 2026, A3, check 1): Mr Khan asks for Zoya's bonafide
 * certificate on Friday 4 December, and on Monday it is in the office's list.
 */

function asked(over: Partial<OfficeCertificateRequest> = {}): OfficeCertificateRequest {
  return {
    id: "c1",
    studentId: "zoya",
    childName: "Zoya Khan",
    certificate: "Bonafide certificate",
    purpose: "her passport",
    askedByName: "Imran Khan",
    askedAt: "2026-12-04T05:00:00Z",
    documentId: null,
    documentState: "none",
    documentOpens: false,
    madeByName: null,
    takenBackAt: null,
    closedAt: null,
    closedByName: null,
    outcome: null,
    reply: null,
    ...over,
  };
}
const format = (name: string, over: Partial<SchoolFormat> = {}): SchoolFormat => ({ id: name, kind: "certificate", name, needs: { child: true, term: false }, ...over });

describe("a family's certificate request in the office's Waiting for you", () => {
  it("names the certificate and the child, who asked and what for, since the day it was asked, and opens it on the child's record", () => {
    expect(certificateRequestItem("dev", asked())).toEqual({
      key: "certificate-request:c1",
      what: "Certificate asked for: Bonafide certificate, Zoya Khan",
      detail: "By Imran Khan, for: her passport",
      dueOn: null,
      arrivedOn: "2026-12-04",
      arrived: "Asked",
      urgent: false,
      href: "/dev/students/zoya#certificate-requests",
      action: "Make certificate",
    });
  });

  it("counts the day it was asked in India's time", () => {
    expect(certificateRequestItem("dev", asked({ askedAt: "2026-12-03T19:00:00Z" }))!.arrivedOn).toBe("2026-12-04");
  });

  it("says who has started it, and stays until it is sent to be issued", () => {
    expect(certificateRequestItem("dev", asked({ documentState: "making", madeByName: "Mrs Das" }))).toMatchObject({
      detail: "By Imran Khan, for: her passport · Mrs Das has started it",
      action: "Open",
    });
  });

  it("leaves the office's list while the principal or the signers have it, and once it is closed or taken back", () => {
    for (const over of [{ documentState: "waiting" }, { documentState: "signing" }, { closedAt: "2026-12-07T05:00:00Z" }, { takenBackAt: "2026-12-07T05:00:00Z" }] as Partial<OfficeCertificateRequest>[]) {
      expect(officeActsOn(asked(over))).toBe(false);
      expect(certificateRequestItem("dev", asked(over))).toBeNull();
    }
  });
});

describe("which of the school's certificates a request is made from", () => {
  it("offers every certificate a family may be offered, one with a blank line for the name included, never a circular or a transfer certificate", () => {
    const formats = [format("Bonafide certificate"), format("Circular", { kind: "circular" }), format("Sports certificate", { needs: { child: false, term: false } }), format("Transfer certificate"), format("School leaving certificate")];
    expect(certificatesToMake(formats).map((f) => f.name)).toEqual(["Bonafide certificate", "Sports certificate"]);
  });

  it("starts with the one the family asked for, whatever its capitals and spaces, and with none when the school has none by that name", () => {
    const formats = [format("Character certificate"), format("Bonafide certificate")];
    expect(certificateNamed(formats, " bonafide  Certificate ")?.id).toBe("Bonafide certificate");
    expect(certificateNamed(formats, "Sports certificate")).toBeNull();
  });

  it("knows the family's words for one of the school's certificates by the same names as the database", () => {
    for (const { schools, asked, same } of CERTIFICATE_NAME_CASES) {
      expect(certificateNamed([format(schools)], asked)?.id ?? null, JSON.stringify([schools, asked])).toBe(same ? schools : null);
    }
  });
});

describe("the note Request issue starts with", () => {
  it("tells the principal who asked and what for, never longer than a note may be", () => {
    expect(issueNoteFor(asked())).toBe("Imran Khan asked for this for: her passport");
    expect(issueNoteFor({ askedByName: "Imran Khan", purpose: "x".repeat(REQUEST_NOTE_MAX) })).toHaveLength(REQUEST_NOTE_MAX);
  });
});
