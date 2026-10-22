"use client";

import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { ROBOT_CHECK_HEADER } from "@/lib/feature-flags";

/**
 * The "I'm not a robot" check on the sign-in page: a Cloudflare Turnstile widget
 * (issues #58 and #352). Once Supabase's CAPTCHA protection is switched on, Auth
 * refuses a request for a code that does not carry a fresh token from this
 * widget, whether the request comes from the page or straight from a script. So
 * asking for codes by the thousand, to learn which addresses have an account or
 * to spend the day's emails (#349), needs a person at a browser.
 *
 * It stays invisible unless Cloudflare is unsure about the visitor; only then
 * does it show a box to tick. On the first step it runs as the page opens, so a
 * token is ready when "Send code" is pressed. On the code step it runs only when
 * "Send a new code" is pressed (`onDemand`): a box appearing there by itself,
 * under "Sign in", would look like part of signing in. A token works once and
 * for five minutes, so each one is fetched afresh.
 *
 * Rahat's own public forms use it too (#349): the website's waitlist, a
 * school's admission form and a new private code. Their token goes to Rahat's
 * server in a header (robotCheckHeaders, below), which asks Cloudflare
 * (lib/robot-check.ts).
 *
 * Cloudflare's own script, loaded from Cloudflare's address as its documentation
 * requires, with no npm package in between.
 */

const SCRIPT_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
// Longer than any real check takes, including a person ticking the box; after
// it, "Sending…" gives way to a sentence instead of spinning for ever.
const WAIT_MS = 60_000;

type Turnstile = {
  render(container: HTMLElement, options: Record<string, unknown>): string | null | undefined;
  execute(widgetId: string): void;
  reset(widgetId: string): void;
  remove(widgetId: string): void;
};

declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

let loading: Promise<Turnstile> | null = null;

// One script for the page, however often the widget is shown.
function loadTurnstile(): Promise<Turnstile> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  loading ??= new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT_SRC;
    script.async = true;
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error("turnstile_missing")));
    script.onerror = () => {
      // A dropped connection or a blocker: the next try loads it afresh.
      loading = null;
      script.remove();
      reject(new Error("turnstile_unreachable"));
    };
    document.head.appendChild(script);
  });
  return loading;
}

export type RobotCheckHandle = {
  /** A fresh token, waiting for the check to finish if it has not yet. Rejects when it cannot finish. */
  takeToken(): Promise<string>;
};

type Waiter = { resolve: (token: string) => void; reject: (error: Error) => void };

/**
 * The header that carries a fresh token to one of Rahat's own forms, or none
 * where the page shows no check. Rejects when the check cannot finish; the form
 * then says so and sends nothing.
 */
export async function robotCheckHeaders(siteKey: string | null, check: RobotCheckHandle | null): Promise<Record<string, string>> {
  if (!siteKey) return {};
  if (!check) throw new Error("turnstile_missing");
  return { [ROBOT_CHECK_HEADER]: await check.takeToken() };
}

export default function RobotCheck({
  siteKey,
  onDemand = false,
  ref,
}: {
  siteKey: string;
  /** Run the check only when a token is asked for, not as soon as it is shown. */
  onDemand?: boolean;
  ref: Ref<RobotCheckHandle>;
}) {
  const container = useRef<HTMLDivElement>(null);
  // Whether Cloudflare is showing its box; it then gets room above it.
  const [shown, setShown] = useState(false);
  const mounted = useRef(false);
  const widgetId = useRef<string | null>(null);
  const token = useRef<string | null>(null);
  // The script could not be loaded: the next request for a token tries again.
  const unreachable = useRef(false);
  // This browser cannot run the check at all.
  const unsupported = useRef(false);
  const waiters = useRef<Waiter[]>([]);

  const failAll = useCallback((error: Error) => {
    for (const waiter of waiters.current.splice(0)) waiter.reject(error);
  }, []);

  // A token is used once: hand it over and clear the widget for the next check,
  // which starts at once on the first step and when asked for on the code step.
  const handOut = useCallback((value: string): string => {
    token.current = null;
    const id = widgetId.current;
    if (id) window.setTimeout(() => window.turnstile?.reset(id), 0);
    return value;
  }, []);

  // Asked for a token on the code step before Cloudflare's script had arrived:
  // run the check as soon as the widget exists.
  const runWhenReady = useRef(false);
  const run = useCallback(() => {
    if (widgetId.current) window.turnstile?.execute(widgetId.current);
    else runWhenReady.current = true;
  }, []);

  const start = useCallback(() => {
    unreachable.current = false;
    loadTurnstile().then(
      (turnstile) => {
        if (!mounted.current || !container.current || widgetId.current) return;
        widgetId.current =
          turnstile.render(container.current, {
            sitekey: siteKey,
            execution: onDemand ? "execute" : "render",
            appearance: "interaction-only",
            size: "flexible",
            // Rahat is light and English only.
            theme: "light",
            language: "en",
            // The token goes to Supabase inside the request, not in a form field.
            "response-field": false,
            callback: (value: string) => {
              const waiter = waiters.current.shift();
              if (waiter) waiter.resolve(handOut(value));
              else token.current = value;
            },
            "expired-callback": () => {
              token.current = null;
            },
            // Turnstile tries again by itself; whoever is waiting is told now.
            "error-callback": (code: string) => {
              token.current = null;
              failAll(new Error(`turnstile_${code}`));
            },
            "unsupported-callback": () => {
              unsupported.current = true;
              failAll(new Error("turnstile_unsupported"));
            },
          }) ?? null;
        if (widgetId.current && runWhenReady.current) {
          runWhenReady.current = false;
          turnstile.execute(widgetId.current);
        }
      },
      (error: Error) => {
        unreachable.current = true;
        failAll(error);
      },
    );
  }, [siteKey, onDemand, failAll, handOut]);

  useImperativeHandle(ref, () => ({
    takeToken() {
      if (token.current) return Promise.resolve(handOut(token.current));
      if (unsupported.current) return Promise.reject(new Error("turnstile_unsupported"));
      return new Promise<string>((resolve, reject) => {
        const timer = window.setTimeout(() => {
          waiters.current = waiters.current.filter((w) => w !== waiter);
          reject(new Error("turnstile_timeout"));
        }, WAIT_MS);
        const waiter: Waiter = {
          resolve: (value) => {
            window.clearTimeout(timer);
            resolve(value);
          },
          reject: (error) => {
            window.clearTimeout(timer);
            reject(error);
          },
        };
        waiters.current.push(waiter);
        if (unreachable.current) start();
        if (onDemand) run();
      });
    },
  }));

  useEffect(() => {
    const element = container.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setShown(element.offsetHeight > 0));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    mounted.current = true;
    start();
    return () => {
      mounted.current = false;
      if (widgetId.current) window.turnstile?.remove(widgetId.current);
      widgetId.current = null;
      token.current = null;
      failAll(new Error("turnstile_gone"));
    };
  }, [start, failAll]);

  return <div ref={container} className={shown ? "mt-5" : undefined} />;
}
