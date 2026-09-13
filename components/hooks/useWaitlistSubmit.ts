"use client";
import { useCallback, useState } from "react";
import { classifyContact } from "@/lib/contact";

export type WaitlistSource = "hero" | "waitlist";

export type WaitlistPayload = {
  contact: string;
  name?: string;
  role?: string;
  school?: string;
  city?: string;
  source: WaitlistSource;
};

export type WaitlistStatus = "idle" | "submitting" | "success" | "error";

const ERROR_MESSAGES = {
  empty: "Please add your email or phone.",
  invalid: "That doesn't look right. Try again?",
  rateLimited: "You just signed up — give it a moment before trying again.",
  server: "Couldn't save. Try again in a moment.",
  network: "No internet. Check your connection and try again.",
} as const;

export function useWaitlistSubmit() {
  const [status, setStatus] = useState<WaitlistStatus>("idle");
  const [error, setError] = useState<string | null>(null);

  const submit = useCallback(async (payload: WaitlistPayload) => {
    const classification = classifyContact(payload.contact);
    if (classification) {
      setError(ERROR_MESSAGES[classification]);
      setStatus("error");
      return false;
    }

    setStatus("submitting");
    setError(null);

    try {
      const res = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contact: payload.contact.trim(),
          name: payload.name?.trim() || "",
          role: payload.role || "",
          school: payload.school?.trim() || "",
          city: payload.city?.trim() || "",
          source: payload.source,
        }),
      });

      let json: { ok?: boolean; error?: string } = {};
      try {
        json = await res.json();
      } catch {
        // Non-JSON response — fall through to status-based handling.
      }

      if (!res.ok || !json.ok) {
        if (res.status === 400 && json.error === "invalid_contact") {
          setError(ERROR_MESSAGES.invalid);
        } else if (res.status === 429) {
          setError(ERROR_MESSAGES.rateLimited);
        } else {
          setError(ERROR_MESSAGES.server);
        }
        setStatus("error");
        return false;
      }

      setStatus("success");
      return true;
    } catch {
      setError(ERROR_MESSAGES.network);
      setStatus("error");
      return false;
    }
  }, []);

  const reset = useCallback(() => {
    setStatus("idle");
    setError(null);
  }, []);

  return { status, error, submit, reset };
}
