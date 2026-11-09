import { afterEach, describe, expect, it, vi } from "vitest";
import { holdPageForRahat, RAHAT_WRITING, RAHAT_WROTE, releasePageAfterRahat, SAVE_WAIT_MS, type WritingDetail, type WroteDetail } from "./rahat-writes";

afterEach(() => vi.useRealTimers());

describe("the bar and a document's page", () => {
  it("asks at once when no page is listening", async () => {
    await expect(holdPageForRahat(new EventTarget())).resolves.toBe(true);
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
    await expect(holdPageForRahat(page)).resolves.toBe(true);
    expect(saved).toBe(true);
  });

  it("does not ask when the page could not save what was typed, so it is not lost under Rahat's change", async () => {
    for (const wait of [Promise.resolve(false), Promise.reject(new Error("offline"))]) {
      const page = new EventTarget();
      page.addEventListener(RAHAT_WRITING, (e) => (e as CustomEvent<WritingDetail>).detail.waits.push(wait));
      await expect(holdPageForRahat(page)).resolves.toBe(false);
    }
  });

  it("does not ask when the save takes too long", async () => {
    vi.useFakeTimers();
    const page = new EventTarget();
    page.addEventListener(RAHAT_WRITING, (e) => (e as CustomEvent<WritingDetail>).detail.waits.push(new Promise(() => undefined)));
    let answer: boolean | null = null;
    void holdPageForRahat(page).then((ok) => (answer = ok));
    await vi.advanceTimersByTimeAsync(SAVE_WAIT_MS - 1);
    expect(answer).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(answer).toBe(false);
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
