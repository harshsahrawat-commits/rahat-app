import { describe, it, expect, vi, beforeEach } from "vitest";

import { recordEvent } from "./events";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("recordEvent", () => {
  it("inserts the event row with every column explicitly set", async () => {
    const supabase = createMockSupabase({
      user: { id: "u1" },
      responses: { "events.insert": { error: null } },
    });

    await recordEvent(supabase as never, {
      schoolId: "school-1",
      actorId: "st1",
      entityType: "mark",
      entityId: "m1",
      action: "mark.recorded",
      payload: { assessment_id: "a1" },
    });

    const insert = supabase.callsFor("events").find((c) => c.method === "insert");
    expect(insert?.args[0]).toEqual({
      school_id: "school-1",
      actor_id: "st1",
      entity_type: "mark",
      entity_id: "m1",
      action: "mark.recorded",
      payload: { assessment_id: "a1" },
      source_document_id: null,
    });
  });

  it("defaults actor, entity, payload, and source document when omitted", async () => {
    const supabase = createMockSupabase({
      user: { id: "u1" },
      responses: { "events.insert": { error: null } },
    });

    await recordEvent(supabase as never, {
      schoolId: "school-1",
      entityType: "class",
      action: "roster.imported",
    });

    const insert = supabase.callsFor("events").find((c) => c.method === "insert");
    expect(insert?.args[0]).toEqual({
      school_id: "school-1",
      actor_id: null,
      entity_type: "class",
      entity_id: null,
      action: "roster.imported",
      payload: {},
      source_document_id: null,
    });
  });

  it("is best-effort: a failed insert is logged, never thrown", async () => {
    const supabase = createMockSupabase({
      user: { id: "u1" },
      responses: { "events.insert": { error: { message: "boom" } } },
    });

    await expect(
      recordEvent(supabase as never, {
        schoolId: "school-1",
        entityType: "student",
        action: "student.updated",
      }),
    ).resolves.toBeUndefined();
    expect(console.error).toHaveBeenCalled();
  });
});
