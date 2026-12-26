import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import AboutChild from "./AboutChild";

/** "About the child" beside a remark, drawn as the writer sees it. */
describe("the results in 'About Aarav', beside the remark Mrs Sharma is writing", () => {
  it("say 'No published results that you can see yet.' when there are none she may see, never that nothing is published", () => {
    const html = renderToStaticMarkup(
      createElement(AboutChild, {
        firstName: "Aarav",
        about: { seesEverySubject: false, results: [], attendance: null, earlier: [], notes: [], siblings: [] },
      }),
    );
    expect(html).toContain("No published results that you can see yet.");
    expect(html).not.toContain("No published results yet.");
  });
});
