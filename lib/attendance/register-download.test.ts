// Who may download a Section's month attendance register, and how the download is asked for
// (register-download.ts; Harsh, 5 December 2026, audit F-169, the plan's check 3 for A-4): the
// Class teacher, the principal, the admin and the office, and nobody else.

import { describe, expect, it } from "vitest";
import { isRegisterKind, mayDownloadRegister, registerDownloadPath, REGISTER_DOWNLOAD_FIELDS, REGISTER_DOWNLOAD_WORDS } from "./register-download";

const THREE_A = "sec-3a";
const THREE_B = "sec-3b";
const FIVE_A = "sec-5a";
const nobody = new Set<string>();

describe("who may download a Section's month register", () => {
  it("Mrs Sharma (teacher; Class teacher of 3-A) downloads 3-A's, not 3-B's", () => {
    const sharma = { readsPage: false, reads: null, keeps: new Set([THREE_A]) };
    expect(mayDownloadRegister(sharma, THREE_A)).toBe(true);
    expect(mayDownloadRegister(sharma, THREE_B)).toBe(false);
  });

  it("Mr Dev (teacher; Maths, Class 6) cannot download 3-A's, though a teacher can read every Section's marks", () => {
    const dev = { readsPage: false, reads: new Set([THREE_A, THREE_B, FIVE_A]), keeps: nobody };
    expect(mayDownloadRegister(dev, THREE_A)).toBe(false);
  });

  it("Mrs Das (office), who opens the read-only attendance page by a link, downloads any Section she reads", () => {
    const das = { readsPage: true, reads: new Set([THREE_A, THREE_B]), keeps: nobody };
    expect(mayDownloadRegister(das, THREE_A)).toBe(true);
    expect(mayDownloadRegister(das, THREE_B)).toBe(true);
  });

  it("Mrs Rao (admin) downloads every Section's", () => {
    expect(mayDownloadRegister({ readsPage: true, reads: "all", keeps: nobody }, THREE_A)).toBe(true);
  });

  it("a principal in charge of Class 5 only downloads Class 5's registers, as the read-only page shows only those", () => {
    const priya = { readsPage: true, reads: new Set([FIVE_A]), keeps: nobody };
    expect(mayDownloadRegister(priya, FIVE_A)).toBe(true);
    expect(mayDownloadRegister(priya, THREE_A)).toBe(false);
  });

  it("a counsellor, who reads attendance but does not open the page, downloads nothing", () => {
    expect(mayDownloadRegister({ readsPage: false, reads: null, keeps: nobody }, THREE_A)).toBe(false);
  });
});

describe("asking for the download", () => {
  it("the form goes to the Section's own address and names the school, the month and the kind in the fields the route reads", () => {
    expect(registerDownloadPath(THREE_A)).toBe("/api/sections/sec-3a/attendance-register");
    expect(REGISTER_DOWNLOAD_FIELDS).toEqual({ school: "school", month: "month", kind: "as" });
  });

  it("two kinds: a PDF and an Excel file", () => {
    expect(isRegisterKind("pdf")).toBe(true);
    expect(isRegisterKind("xlsx")).toBe(true);
    for (const other of ["csv", "docx", "", null, undefined]) expect(isRegisterKind(other)).toBe(false);
  });

  it("the buttons and the field read one word each, as Harsh asked on 8 December 2026", () => {
    expect(REGISTER_DOWNLOAD_WORDS.month).toBe("Month");
    expect(REGISTER_DOWNLOAD_WORDS.pdf).toBe("PDF");
    expect(REGISTER_DOWNLOAD_WORDS.excel).toBe("Excel");
  });
});
