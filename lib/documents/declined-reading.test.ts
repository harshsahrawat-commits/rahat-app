// A file Claude declines to read is reported as declined, not as a reading that failed (#508). A declined
// answer need not fit the shape asked for, so these go through the real SDK with only the network stood in.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readStudentLayout } from "@/lib/adapting/student-layout-reader";
import { readPlannerPages } from "@/lib/calendar/planner-reader";
import { sortWorkingFile } from "@/lib/leaving/file-sort";
import { readExampleCard } from "./example-reader";

beforeEach(() => {
  vi.stubEnv("ANTHROPIC_API_KEY", "sk-test");
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal("fetch", async () =>
    new Response(
      JSON.stringify({
        id: "msg_1",
        type: "message",
        role: "assistant",
        model: "claude-sonnet-5-5",
        content: [{ type: "text", text: "I can't help with this file." }],
        stop_reason: "refusal",
        usage: { input_tokens: 1, output_tokens: 1 },
      }),
      { headers: { "content-type": "application/json" } },
    ),
  );
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("A file Claude declines to read", () => {
  const pdf = Buffer.from("%PDF-1.4");

  it("is reported as declined for a report card", async () => {
    expect(await readExampleCard({ kind: "pdf", data: pdf })).toEqual({ ok: false, reason: "refused" });
  });

  it("is reported as declined for a student list's layout, with what the call used", async () => {
    expect(await readStudentLayout("Name | Class")).toMatchObject({ ok: false, reason: "refused", usage: { inputTokens: 1, outputTokens: 1 } });
  });

  it("is reported as declined for a leaver's working file, with what the call used", async () => {
    const sorted = await sortWorkingFile("Sunita Gupta", [{ key: "group:6b", label: "Hindi, 6-B" }], { kind: "text", title: "Notes", text: "Week 1" });
    expect(sorted).toMatchObject({ unsure: "refused", usage: { inputTokens: 1, outputTokens: 1 } });
  });

  it("is reported as declined for a year planner", async () => {
    const pages = [{ contentType: "application/pdf" as const, data: pdf }];
    expect(await readPlannerPages(pages, { sessionName: "2027-28", startsOn: "2027-04-01", endsOn: "2028-03-31", classes: [] })).toEqual({ ok: false, reason: "refused" });
  });
});
