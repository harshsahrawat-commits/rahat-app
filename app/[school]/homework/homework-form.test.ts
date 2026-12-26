// The form that changes a piece of homework takes the day the piece already
// has, also once that day has come (docs/homework.md, "The due day"): Mrs Rao
// corrects "page 12" on the very Thursday it is due. A browser refuses a day
// before the box's earliest by itself, before Rahat is asked, so the form
// turns that check off and says itself why a day will not do.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/app/actions/homework", () => ({ setHomework: vi.fn(), changeHomework: vi.fn(), deleteHomework: vi.fn() }));

import HomeworkForm from "./HomeworkForm";

const days = { first: "2027-01-08", yearAhead: false, last: "2027-03-31", closed: { "2027-01-10": "Sunday" } };
const html = (dueOn: string) =>
  renderToStaticMarkup(
    createElement(HomeworkForm, {
      slug: "sunrise",
      back: "/sunrise/homework",
      mode: "change",
      of: { id: "g-hindi-4a", label: "Hindi, 4-A", days },
      piece: { id: "h-1", body: "Write page 12 again", dueOn, changedAt: null, files: [] },
    }),
  );

describe("The form that changes homework", () => {
  it("on Thursday 7 January Mrs Rao can still correct homework due that day: the browser does not refuse it, and nothing says the day will not do", () => {
    const form = html("2027-01-07");
    expect(form).toMatch(/<form[^>]* novalidate=""/i);
    expect(form).toContain('value="2027-01-07"');
    expect(form).not.toContain('aria-invalid="true"');
  });
});
