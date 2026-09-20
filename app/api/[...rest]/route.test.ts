import { describe, expect, it } from "vitest";
import * as route from "./route";

describe("app/api/[...rest] — an API address that matches no handler", () => {
  it("answers 404 as JSON for every method", async () => {
    for (const method of ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"] as const) {
      const res = route[method]();
      expect(res.status, method).toBe(404);
      expect(await res.json(), method).toEqual({ ok: false, error: "not_found" });
    }
  });
});
