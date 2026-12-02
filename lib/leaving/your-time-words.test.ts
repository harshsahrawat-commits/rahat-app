// Which addresses a member of staff sees in the days after their last day
// (the leaving plan, Part 9, check 8): Your time at the school and the pages
// beneath it, and nothing else of the school.

import { describe, expect, it } from "vitest";
import { isYourTimePath, questionStatus, YOUR_TIME_DOWNLOADS } from "./your-time-words";

describe("Mr Khan in the days after his last day sees Your time at the school, and is sent there from any other page", () => {
  it("keeps him on Your time at the school, his payslip and his message to the office", () => {
    expect(isYourTimePath("/greenfield/your-time", "greenfield")).toBe(true);
    expect(isYourTimePath("/greenfield/your-time/pay/2026-10", "greenfield")).toBe(true);
    expect(isYourTimePath("/greenfield/your-time/messages/7b0f2c1e-0000-4000-8000-000000000001", "greenfield")).toBe(true);
  });

  it("sends him there from the home page, Students, the Workspace, Messages and a look-alike address", () => {
    for (const path of ["/greenfield", "/greenfield/students", "/greenfield/workspace", "/greenfield/messages", "/greenfield/your-timetable", "/other-school/your-time"]) {
      expect(isYourTimePath(path, "greenfield"), path).toBe(false);
    }
  });
});

describe("Mr Khan's questions to the office say whose turn it is", () => {
  it("says the office answered when its reply is the last word, and waiting for the office when his is", () => {
    expect(questionStatus("open", "recipient")).toBe("The office answered");
    expect(questionStatus("open", "asker")).toBe("Waiting for the office");
    expect(questionStatus("done", "recipient")).toBe("Closed");
    expect(questionStatus("withdrawn", "asker")).toBe("Closed");
  });
});

describe("Mr Khan signs in only to Your time at the school, with his payslips, his own files and messages to the office (check 8)", () => {
  it("offers each of his own files in a form he can keep: a Rahat document or presentation as a PDF, a sheet as an Excel file, an upload as it was", () => {
    expect(YOUR_TIME_DOWNLOADS.document).toEqual({ as: "pdf", label: "PDF" });
    expect(YOUR_TIME_DOWNLOADS.slides).toEqual({ as: "pdf", label: "PDF" });
    expect(YOUR_TIME_DOWNLOADS.sheet).toEqual({ as: "xlsx", label: "Excel file" });
    expect(YOUR_TIME_DOWNLOADS.upload).toBeUndefined();
  });
});
