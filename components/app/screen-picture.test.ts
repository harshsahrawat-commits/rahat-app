import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dropScreenPicture, heldScreenPicture, pageSchool, PICTURE_SEND_MS, PICTURE_WAIT_MS, pressFeedback, sendScreenPicture, takeScreenPicture, wentElsewhere, whenPictureSent } from "./screen-picture";

/**
 * The picture between the press of Feedback and Send. Drawing it needs a real
 * browser, so journey 42 checks that (docs/user-journeys.md); here: whose box
 * it is offered in, that it never keeps anyone waiting, and how it is sent.
 */

const picture = new Blob([new Uint8Array([1, 2, 3])], { type: "image/jpeg" });
const drawn = async () => picture;
const DEV = "dev-school";

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  dropScreenPicture();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the picture waiting for the Feedback page", () => {
  it("is offered in the box of the school it was taken at, on that side alone, and is gone once she leaves the page", async () => {
    await takeScreenPicture("staff", DEV, drawn);
    expect(heldScreenPicture("staff", DEV)).toBe(picture);
    expect(heldScreenPicture("staff", "other-school")).toBeNull();
    expect(heldScreenPicture("parent", DEV)).toBeNull();
    dropScreenPicture();
    expect(heldScreenPicture("staff", DEV)).toBeNull();
  });

  it("of a child's page goes only to that child's school when a parent has children at two; of the family's home, to either", async () => {
    await takeScreenPicture("parent", "school-of-riya", drawn);
    expect(heldScreenPicture("parent", "school-of-riya")).toBe(picture);
    expect(heldScreenPicture("parent", "school-of-arjun")).toBeNull();
    await takeScreenPicture("parent", null, drawn);
    expect(heldScreenPicture("parent", "school-of-riya")).toBe(picture);
    expect(heldScreenPicture("parent", "school-of-arjun")).toBe(picture);
  });

  it("knows the school of a page that is one school's, a child's, a notice's or a message's, from the page itself", () => {
    const page = (school: string | null) => ({ querySelector: (find: string) => (find === "[data-page-school]" && school !== null ? { getAttribute: () => school } : null) }) as unknown as ParentNode;
    expect(pageSchool(page("school-of-riya"))).toBe("school-of-riya");
    // The family's home, or a page still loading, names none.
    expect(pageSchool(page(null))).toBeNull();

    // Every parent page about one child, notice or message, and a new message, says whose it is.
    const family = path.join(process.cwd(), "app/parent/(family)");
    const ofOne = readdirSync(family, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith("page.tsx") && (f.includes("[") || f.startsWith(path.join("messages", "new"))));
    expect(ofOne).toHaveLength(5);
    for (const file of ofOne) {
      const shown = /from "(?:\.\.\/)+(\w+)"/.exec(readFileSync(path.join(family, file), "utf8"))?.[1];
      const screen = path.join(process.cwd(), "app/parent", `${shown}.tsx`);
      expect(existsSync(screen), file).toBe(true);
      expect(readFileSync(screen, "utf8"), file).toMatch(/<section\s[^>]*data-page-school=\{/);
    }
  });

  it("never keeps the Feedback page waiting: one that fails, or takes too long, is left out, and a late one is not offered", async () => {
    await takeScreenPicture("staff", DEV, async () => {
      throw new Error("no canvas");
    });
    expect(heldScreenPicture("staff", DEV)).toBeNull();

    vi.useFakeTimers();
    let arrive: (b: Blob) => void = () => {};
    const slow = takeScreenPicture("staff", DEV, () => new Promise<Blob>((resolve) => (arrive = resolve)));
    await vi.advanceTimersByTimeAsync(PICTURE_WAIT_MS);
    await slow;
    arrive(picture);
    await vi.advanceTimersByTimeAsync(0);
    expect(heldScreenPicture("staff", DEV)).toBeNull();
  });

  it("is replaced by the next press, so an older page is never the one shown", async () => {
    await takeScreenPicture("staff", DEV, drawn);
    await takeScreenPicture("staff", DEV, async () => null);
    expect(heldScreenPicture("staff", DEV)).toBeNull();
  });
});

describe("going somewhere else while the picture is being taken", () => {
  // A press on something, inside or outside a link or a button.
  const pressOn = (page: EventTarget, control: object | null) => {
    const e = new Event("click");
    Object.defineProperty(e, "target", { value: { closest: () => control } });
    page.dispatchEvent(e);
  };
  const row = {} as Element;

  it("counts as going: the Calendar row, a button on the page, or a page that changed by itself; the Feedback page then never opens over it", () => {
    const page = new EventTarget();
    let at = "/dev-school/attendance";
    const calendar = wentElsewhere(row, page, () => at);
    pressOn(page, {});
    expect(calendar.gone()).toBe(true);

    const back = wentElsewhere(row, page, () => at);
    at = "/dev-school";
    expect(back.gone()).toBe(true);
  });

  it("does not count: waiting, pressing Feedback again, or pressing an empty part of the page", () => {
    const page = new EventTarget();
    const went = wentElsewhere(row, page, () => "/dev-school/attendance");
    pressOn(page, row);
    pressOn(page, null);
    expect(went.gone()).toBe(false);
    // Once stopped, it no longer listens.
    went.stop();
    pressOn(page, {});
    expect(went.gone()).toBe(false);
  });
});

describe("pressing Feedback again while a picture is still being taken", () => {
  // A press whose picture arrives when the test says so, and whether she has gone somewhere else since.
  const press = () => {
    let arrive: (b: Blob | null) => void = () => {};
    let left = false;
    const watch = vi.fn(() => ({ gone: () => left, stop: () => {} }));
    const opens = pressFeedback(watch, "staff", DEV, () => new Promise((resolve) => (arrive = resolve)));
    return { opens, watch, arrive: (b: Blob | null) => arrive(b), goElsewhere: () => (left = true) };
  };

  it("on the same page takes nothing twice: the first press opens the Feedback page, with its picture", async () => {
    const first = press();
    const second = press();
    expect(await second.opens).toBe(false);
    expect(second.watch).not.toHaveBeenCalled();
    first.arrive(picture);
    expect(await first.opens).toBe(true);
    expect(heldScreenPicture("staff", DEV)).toBe(picture);
  });

  it("after she went to the Calendar opens the Feedback page with the Calendar's picture, whichever is drawn first", async () => {
    const calendar = new Blob([new Uint8Array([4, 5])], { type: "image/jpeg" });
    for (const order of ["first page first", "Calendar first"]) {
      const onAttendance = press();
      onAttendance.goElsewhere();
      const onCalendar = press();
      if (order === "first page first") {
        onAttendance.arrive(picture);
        expect(await onAttendance.opens, order).toBe(false);
        onCalendar.arrive(calendar);
        expect(await onCalendar.opens, order).toBe(true);
      } else {
        onCalendar.arrive(calendar);
        expect(await onCalendar.opens, order).toBe(true);
        onAttendance.arrive(picture);
        expect(await onAttendance.opens, order).toBe(false);
      }
      expect(heldScreenPicture("staff", DEV), order).toBe(calendar);
    }
  });

  it("is not needed when she only went somewhere else: nothing opens, and no picture waits", async () => {
    const only = press();
    only.goElsewhere();
    only.arrive(picture);
    expect(await only.opens).toBe(false);
    expect(heldScreenPicture("staff", DEV)).toBeNull();
    // The next press starts afresh.
    const next = press();
    next.arrive(picture);
    expect(await next.opens).toBe(true);
  });
});

describe("sending the picture", () => {
  it("goes to Rahat's own address with the key of its words, and is tried again once when the server fails", async () => {
    const fetched = vi.fn().mockResolvedValueOnce(new Response(null, { status: 502 })).mockResolvedValueOnce(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetched);
    expect(await sendScreenPicture("k-1", picture)).toBe(true);
    expect(fetched).toHaveBeenCalledTimes(2);
    const [url, init] = fetched.mock.calls[0]!;
    expect(url).toBe("/api/feedback/picture?key=k-1");
    expect(init).toMatchObject({ method: "POST", body: picture, headers: { "Content-Type": "image/jpeg" } });
  });

  it("says it did not go when it is turned away, when the server fails twice, or with no network, and never throws", async () => {
    const refused = vi.fn().mockResolvedValue(new Response(null, { status: 403 }));
    vi.stubGlobal("fetch", refused);
    expect(await sendScreenPicture("k-1", picture)).toBe(false);
    expect(refused).toHaveBeenCalledTimes(1);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 502 })));
    expect(await sendScreenPicture("k-1", picture)).toBe(false);
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
    expect(await sendScreenPicture("k-1", picture)).toBe(false);
  });

  it("gives up on weak wifi after twenty seconds in all, so the box never stays on Sending once the words are saved", async () => {
    vi.useFakeTimers();
    // A connection that hangs until the browser is told to stop, as a real request does.
    const hangs = vi.fn((_url: string, init: RequestInit) => new Promise<Response>((_, reject) => {
      if (init.signal!.aborted) reject(init.signal!.reason);
      init.signal!.addEventListener("abort", () => reject(init.signal!.reason));
    }));
    vi.stubGlobal("fetch", hangs);
    let answer: boolean | null = null;
    void sendScreenPicture("k-1", picture).then((sent) => (answer = sent));
    expect(PICTURE_SEND_MS).toBe(20_000);
    await vi.advanceTimersByTimeAsync(PICTURE_SEND_MS - 1);
    expect(answer).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(answer).toBe(false);
  });

  it("once sent, is let go everywhere: a parent's box for the second school no longer offers it; one that did not go stays", async () => {
    await takeScreenPicture("parent", null, drawn);
    const secondBox = vi.fn();
    const stop = whenPictureSent(secondBox);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 502 })));
    await sendScreenPicture("k-1", picture);
    expect(secondBox).not.toHaveBeenCalled();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}", { status: 200 })));
    await sendScreenPicture("k-2", picture);
    expect(secondBox).toHaveBeenCalledTimes(1);
    expect(heldScreenPicture("parent", "school-of-arjun")).toBeNull();
    stop();
    await sendScreenPicture("k-3", picture);
    expect(secondBox).toHaveBeenCalledTimes(1);
  });
});
