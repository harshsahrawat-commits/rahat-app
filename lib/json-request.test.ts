import { describe, expect, it } from "vitest";
import { isJsonRequest } from "./json-request";

const typed = (value?: string) => new Headers(value === undefined ? {} : { "content-type": value });

describe("isJsonRequest", () => {
  it("takes application/json, in any case, with or without parameters", () => {
    for (const value of ["application/json", "Application/JSON", "application/json; charset=utf-8", " application/json ;charset=UTF-8"]) {
      expect(isJsonRequest(typed(value)), value).toBe(true);
    }
  });

  it("refuses a type that only contains the words, or none (#353)", () => {
    for (const value of [
      "application/x-www-form-urlencoded; x=application/json",
      "text/plain; application/json",
      "application/json-patch+json",
      "application/jsonx",
      "multipart/form-data",
      "",
    ]) {
      expect(isJsonRequest(typed(value)), value).toBe(false);
    }
    expect(isJsonRequest(typed())).toBe(false);
  });
});
