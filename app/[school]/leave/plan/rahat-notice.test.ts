import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { LEAVE_COPY } from "../copy";
import type { RahatPlanView } from "../rahat-plan-read";

/**
 * What the top of the plan's page says while Rahat writes (docs/leave.md,
 * "Rahat's own plan"): whose plan is on the page meanwhile, said once, both to
 * whoever pressed "Write again" and to whoever opens the page then.
 */

vi.mock("@/components/app/use-refresh-page", () => ({ useRefreshPage: () => () => {} }));

import { RahatNotice } from "./RahatPart";
import WritePlan from "./WritePlan";

const R = LEAVE_COPY.plan.rahat;
const VIEW: RahatPlanView = { state: "written", stops: [], since: [], canWrite: false, writing: true, writtenAt: "2026-12-22T05:00:00Z", summary: "Mr Nair can take both classes.", papers: [], duties: [], events: [] };
const says = (html: string) => ({ again: html.split(R.writingAgain).length - 1, first: html.split(R.writing.replaceAll("'", "&#x27;")).length - 1 });
const notice = (view: Partial<RahatPlanView>) => says(renderToStaticMarkup(createElement(RahatNotice, { slug: "sunrise", staffId: "sharma", startsOn: "2027-01-04", partlyFree: [], rahat: { ...VIEW, ...view } })));
/** The line under the button while the page's own request is on its way. */
const asking = (more: { shown: boolean; saidWriting: boolean }) =>
  says(renderToStaticMarkup(createElement(WritePlan, { slug: "sunrise", staffId: "sharma", startsOn: "2027-01-04", atOnce: true, again: true, saidFailed: false, beingWritten: false, ...more })));

describe("what the page of a long leave's plan says while Rahat writes", () => {
  it("opened while a new plan is written in place of Rahat's own: this one stays until it is ready", () => {
    expect(notice({})).toEqual({ again: 1, first: 0 });
    expect(notice({ since: ["events"] })).toEqual({ again: 1, first: 0 });
    expect(notice({ writing: false, canWrite: true })).toEqual({ again: 0, first: 0 });
  });

  it("opened while the first plan is written, or one in place of a plan that no longer holds: until then it is the plan by the school's rules", () => {
    expect(notice({ state: "writing", writtenAt: null })).toEqual({ again: 0, first: 1 });
  });

  it("whoever asks reads the same words, once", () => {
    expect(asking({ shown: true, saidWriting: false })).toEqual({ again: 1, first: 0 });
    expect(asking({ shown: false, saidWriting: false })).toEqual({ again: 0, first: 1 });
    expect(asking({ shown: true, saidWriting: true })).toEqual({ again: 0, first: 0 });
  });
});
