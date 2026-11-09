import { afterEach, describe, expect, it, vi } from "vitest";
import { holdPageForRahat, RAHAT_WRITING, RAHAT_WROTE, releasePageAfterRahat, SAVE_WAIT_MS, type WritingDetail, type WroteDetail } from "./rahat-writes";

afterEach(() => vi.useRealTimers());

describe("the bar and a document's page", () => {
  it("asks at once when no page is listening", async () => {
    await expect(holdPageForRahat(new EventTarget())).resolves.toBeUndefined();
  });

  it("waits for the page's save before Rahat answers", async () => {
    const page = new EventTarget();
    let saved = false;
    page.addEventListener(RAHAT_WRITING, (e) =>
      (e as CustomEvent<WritingDetail>).detail.waits.push(
        new Promise((done) =>
          setTimeout(() => {
            saved = true;
            done(true);
          }, 10),
        ),
      ),
    );
    await holdPageForRahat(page);
    expect(saved).toBe(true);
  });

  it("asks anyway when the save takes too long", async () => {
    vi.useFakeTimers();
    const page = new EventTarget();
    page.addEventListener(RAHAT_WRITING, (e) => (e as CustomEvent<WritingDetail>).detail.waits.push(new Promise(() => undefined)));
    let asked = false;
    void holdPageForRahat(page).then(() => (asked = true));
    await vi.advanceTimersByTimeAsync(SAVE_WAIT_MS - 1);
    expect(asked).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(asked).toBe(true);
  });

  it("tells the page whether Rahat changed the document", () => {
    const page = new EventTarget();
    const heard: boolean[] = [];
    page.addEventListener(RAHAT_WROTE, (e) => heard.push((e as CustomEvent<WroteDetail>).detail.changed));
    releasePageAfterRahat(true, page);
    releasePageAfterRahat(false, page);
    expect(heard).toEqual([true, false]);
  });
});
