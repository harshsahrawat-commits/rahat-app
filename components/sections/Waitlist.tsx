"use client";

import { useState } from "react";
import { EMAIL_REGEX } from "@/lib/contact";
// Single source of truth for role options — the same array the /api/waitlist
// route allowlists against, so what the user picks is always what gets stored.
// Do NOT reintroduce a local list here (that drift dropped every role but
// "Other" to "" — see lib/waitlist.ts).
import { WAITLIST_ROLES } from "@/lib/waitlist";

type Fields = {
  name: string;
  email: string;
  role: string;
  school: string;
  city: string;
};

type FieldErrors = Partial<Record<keyof Fields, string>>;

type Status = "idle" | "submitting" | "success";

const EMPTY: Fields = { name: "", email: "", role: "", school: "", city: "" };

export default function Waitlist() {
  const [f, setF] = useState<Fields>(EMPTY);
  const [fieldErr, setFieldErr] = useState<FieldErrors>({});
  const [formErr, setFormErr] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>("idle");

  const set =
    (k: keyof Fields) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      setF((s) => ({ ...s, [k]: e.target.value }));

  function validate(): FieldErrors {
    const next: FieldErrors = {};
    if (!f.name.trim()) next.name = "Please add your name.";
    if (!EMAIL_REGEX.test(f.email.trim())) next.email = "Enter a valid email.";
    if (!f.role) next.role = "Pick a role.";
    if (!f.school.trim()) next.school = "Which school?";
    return next;
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormErr(null);

    const next = validate();
    setFieldErr(next);
    if (Object.keys(next).length) return;

    setStatus("submitting");

    try {
      // Same payload + fetch shape the existing waitlist form uses. The API
      // expects `contact` (email or phone) — the design's email maps onto it.
      const res = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contact: f.email.trim(),
          name: f.name.trim(),
          role: f.role,
          school: f.school.trim(),
          city: f.city.trim(),
          source: "waitlist",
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
          setFormErr("That email doesn't look right. Try again?");
        } else if (res.status === 429) {
          setFormErr(
            "You just signed up — give it a moment before trying again.",
          );
        } else {
          setFormErr("Couldn't save. Try again in a moment.");
        }
        setStatus("idle");
        return;
      }

      setStatus("success");
    } catch {
      setFormErr("No internet. Check your connection and try again.");
      setStatus("idle");
    }
  }

  const submitting = status === "submitting";
  const firstName = f.name.trim().split(" ")[0];

  return (
    <section className="section" id="waitlist">
      <div className="wrap">
        <div className="waitlist">
          <div className="wl-grid">
            <div>
              <p className="eyebrow">Early access</p>
              <h2 className="h2" style={{ marginTop: "16px", maxWidth: "12ch" }}>
                Bring Rahat to your school.
              </h2>
              <p className="lede" style={{ marginTop: "20px", maxWidth: "42ch" }}>
                Join the waitlist for early access and a demo. We import your old
                system&apos;s data and run side by side, so switching is free and
                nothing is lost.
              </p>
              <p
                className="deva"
                style={{
                  fontSize: "30px",
                  color: "var(--accent)",
                  marginTop: "28px",
                }}
              >
                राहत
              </p>
            </div>

            <div>
              {status === "success" ? (
                <div className="wl-success" role="status" aria-live="polite">
                  <div className="tick" aria-hidden="true">
                    ✓
                  </div>
                  <h3 className="h3" style={{ color: "var(--bg)" }}>
                    You&apos;re on the list
                    {firstName ? ", " + firstName : ""}.
                  </h3>
                  <p
                    style={{
                      margin: 0,
                      color: "color-mix(in srgb, var(--bg) 78%, transparent)",
                      fontSize: "16px",
                    }}
                  >
                    We&apos;ll be in touch at{" "}
                    <strong style={{ color: "var(--bg)" }}>
                      {f.email.trim()}
                    </strong>{" "}
                    about early access for {f.school.trim() || "your school"}.
                    Every teacher&apos;s evening back. Thank you for helping us
                    start.
                  </p>
                </div>
              ) : (
                <form className="form-row" onSubmit={onSubmit} noValidate>
                  <div className="form-row form-2">
                    <div className={"field" + (fieldErr.name ? " err" : "")}>
                      <label htmlFor="wl-name">Your name</label>
                      <input
                        id="wl-name"
                        value={f.name}
                        onChange={set("name")}
                        placeholder="Priya Sharma"
                        autoComplete="name"
                        disabled={submitting}
                      />
                      {fieldErr.name && (
                        <span className="msg">{fieldErr.name}</span>
                      )}
                    </div>
                    <div className={"field" + (fieldErr.role ? " err" : "")}>
                      <label htmlFor="wl-role">Your role</label>
                      <select
                        id="wl-role"
                        value={f.role}
                        onChange={set("role")}
                        disabled={submitting}
                      >
                        <option value="" disabled>
                          Select…
                        </option>
                        {WAITLIST_ROLES.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                      {fieldErr.role && (
                        <span className="msg">{fieldErr.role}</span>
                      )}
                    </div>
                  </div>

                  <div className={"field" + (fieldErr.email ? " err" : "")}>
                    <label htmlFor="wl-email">Email</label>
                    <input
                      id="wl-email"
                      type="email"
                      value={f.email}
                      onChange={set("email")}
                      placeholder="priya@school.edu.in"
                      autoComplete="email"
                      disabled={submitting}
                    />
                    {fieldErr.email && (
                      <span className="msg">{fieldErr.email}</span>
                    )}
                  </div>

                  <div className="form-row form-2">
                    <div className={"field" + (fieldErr.school ? " err" : "")}>
                      <label htmlFor="wl-school">School</label>
                      <input
                        id="wl-school"
                        value={f.school}
                        onChange={set("school")}
                        placeholder="Greenfield Public School"
                        disabled={submitting}
                      />
                      {fieldErr.school && (
                        <span className="msg">{fieldErr.school}</span>
                      )}
                    </div>
                    <div className="field">
                      <label htmlFor="wl-city">City</label>
                      <input
                        id="wl-city"
                        value={f.city}
                        onChange={set("city")}
                        placeholder="Delhi"
                        autoComplete="address-level2"
                        disabled={submitting}
                      />
                    </div>
                  </div>

                  {formErr && (
                    <p
                      className="wl-note"
                      role="alert"
                      style={{ color: "var(--accent)" }}
                    >
                      {formErr}
                    </p>
                  )}

                  <div className="wl-submit">
                    <button type="submit" className="btn" disabled={submitting}>
                      {submitting ? "One moment…" : "Request early access"}
                    </button>
                  </div>
                  <p className="wl-note">
                    No spam. We&apos;ll only write about your early access.
                  </p>
                </form>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
