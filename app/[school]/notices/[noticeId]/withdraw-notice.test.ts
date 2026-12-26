// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_TERMS } from "@/lib/terms";
import WithdrawNotice from "./WithdrawNotice";

vi.mock("@/app/actions/notices", () => ({ withdrawNotice: vi.fn() }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function buttons(props: { takenOver?: boolean; rewritable?: boolean }) {
  const at = document.createElement("div");
  const root = createRoot(at);
  await act(async () => root.render(createElement(WithdrawNotice, { school: "sunrise", noticeId: "n1", terms: DEFAULT_TERMS, rewritable: true, ...props })));
  const names = [...at.querySelectorAll("button")].map((b) => b.textContent);
  await act(async () => root.unmount());
  return names;
}

describe("the Withdraw buttons on a sent notice", () => {
  it("offers Withdraw and Withdraw & edit while she may still write to those families", async () => {
    expect(await buttons({})).toEqual(["Withdraw", "Withdraw & edit"]);
  });

  it("offers Withdraw alone once she may no longer write to them", async () => {
    expect(await buttons({ rewritable: false })).toEqual(["Withdraw"]);
  });
});
