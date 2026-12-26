import { describe, expect, it } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import { addedFilesOf } from "./added-files";

/**
 * How a page asks for a notice's own files (added-files.ts). Who gets them is
 * the database's rule, proven in supabase/rls.integration.test.ts.
 */

const ZOO_TRIP = "00000000-0000-4000-8000-0000000000b1";

describe("the files Mrs Rao added to the zoo trip's notice", () => {
  it("are asked for that notice alone, in the order she added them: the form first, then the packing list", async () => {
    const supabase = createMockSupabase({ responses: { "notice_added_files.select": { data: [{ id: "f1", name: "Zoo trip form.pdf" }, { id: "f2", name: "Packing list.pdf" }] } } });
    const { data } = await addedFilesOf(supabase as never, ZOO_TRIP);
    expect(data?.map((f) => f.name)).toEqual(["Zoo trip form.pdf", "Packing list.pdf"]);
    const asked = supabase.callsFor("notice_added_files").map((c) => [c.method, ...c.args]);
    expect(asked).toContainEqual(["eq", "notice_id", ZOO_TRIP]);
    expect(asked.filter(([method]) => method === "order")).toEqual([["order", "position", { ascending: true }]]);
  });
});
