import { describe, expect, it } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import { readFilesReceiver } from "./leaving-read";

/**
 * Who receives a leaver's working files, as her page in School set-up shows
 * the admin's choice (leaver_files, L7a) beside the colleagues Rahat still
 * accepts (files_receiver_choices(), L7b). Mrs Sharma is leaving; the admin
 * chose Mr Rao, who has since been given a last day of his own, so Rahat no
 * longer offers him, though the choice stands until he has gone.
 */

const SCHOOL = "00000000-0000-4000-8000-000000000001";
const STAFF = [
  { id: "sharma", full_name: "Meena Sharma", email: null, user_id: "u-sharma" },
  { id: "rao", full_name: "Vikram Rao", email: null, user_id: "u-rao" },
  { id: "iyer", full_name: "Anita Iyer", email: null, user_id: "u-iyer" },
];

const read = (chosen: string | null) =>
  readFilesReceiver(
    createMockSupabase({
      responses: {
        "leaver_files.select": { data: chosen ? [{ chosen_id: chosen, passed_to: null, passed_at: null }] : [], error: null },
        "rpc.files_receiver_choices": { data: ["iyer"], error: null },
        "staff.select": { data: STAFF, error: null },
      },
    }) as never,
    SCHOOL,
    "sharma",
  );

describe("who receives a leaver's working files, on her page", () => {
  it("keeps showing Mr Rao, whom the admin chose before he was given a last day of his own, rather than Nobody chosen", async () => {
    const view = await read("rao");
    expect(view.chosenId).toBe("rao");
    expect(view.earlier).toEqual({ id: "rao", name: "Vikram Rao" });
    expect(view.colleagues).toEqual([{ id: "iyer", name: "Anita Iyer" }]);
  });

  it("has no earlier choice when the colleague chosen is still on offer, or nobody was chosen", async () => {
    expect((await read("iyer")).earlier).toBeNull();
    expect((await read(null)).earlier).toBeNull();
  });
});
