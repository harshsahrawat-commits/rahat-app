"use client";

// Reuse the established waitlist API and validators; a save is successful only after its response.
// The "I'm not a robot" check (#349) starts when the form is first touched, so Cloudflare's script loads only
// for someone joining, not on every page of the website.
import { useEffect, useRef, useState, type RefObject } from "react";
import RobotCheck, { robotCheckHeaders, type RobotCheckHandle } from "@/components/auth/RobotCheck";
import { WAITLIST_ROLES } from "@/lib/waitlist";
import { EMAIL_REGEX } from "@/lib/contact";
import ButtonOutline from "./ButtonOutline";

type Field = "name" | "role" | "email" | "school" | "city";
const FIELD_NAMES: Field[] = ["name", "role", "email", "school", "city"];
const ROBOT_CHECK_FAILED = "We couldn’t check that you’re a person. Please try again in a moment, or use another browser.";

export default function WaitlistDialog({ dialogRef, onClose, robotCheckSiteKey }: {
  dialogRef: RefObject<HTMLDialogElement | null>;
  onClose: () => void;
  /** The check's site key, from the server (lib/feature-flags.ts); none, no check. */
  robotCheckSiteKey: string | null;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const successRef = useRef<HTMLDivElement>(null);
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [error, setError] = useState("");
  const [success, setSuccess] = useState<{ name: string; email: string } | null>(null);
  const [started, setStarted] = useState(false);
  const robotCheck = useRef<RobotCheckHandle>(null);
  useEffect(() => { if (success) successRef.current?.focus(); }, [success]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    const data = new FormData(event.currentTarget);
    const values = Object.fromEntries(FIELD_NAMES.map(key => [key, String(data.get(key) ?? "").trim()])) as Record<Field, string>;
    const nextErrors: Partial<Record<Field, string>> = {};
    if (!values.name) nextErrors.name = "Please add your name.";
    if (!(WAITLIST_ROLES as readonly string[]).includes(values.role)) nextErrors.role = "Pick a role.";
    if (!EMAIL_REGEX.test(values.email)) nextErrors.email = "Enter a valid email.";
    if (!values.school) nextErrors.school = "Which school?";
    setErrors(nextErrors);
    setError("");
    const invalid = FIELD_NAMES.find(key => nextErrors[key]);
    if (invalid) {
      (formRef.current?.elements.namedItem(invalid) as HTMLElement | null)?.focus();
      return;
    }
    busy.current = true;
    setPending(true);
    let check: Record<string, string>;
    try {
      check = await robotCheckHeaders(robotCheckSiteKey, robotCheck.current);
    } catch {
      setError(ROBOT_CHECK_FAILED);
      busy.current = false;
      setPending(false);
      return;
    }
    try {
      const response = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...check },
        body: JSON.stringify({ contact: values.email, name: values.name, role: values.role, school: values.school, city: values.city, source: "waitlist" }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result.ok !== true) {
        setError(response.status === 429 ? "Please wait a moment before trying again." : result.error === "robot_check" ? ROBOT_CHECK_FAILED : "Couldn’t save your details. Please try again in a moment.");
        return;
      }
      setSuccess({ name: values.name.split(/\s+/)[0], email: values.email });
    } catch {
      setError("Couldn’t connect. Check your connection and try again.");
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  function field(name: Field, label: string, placeholder: string) {
    return <div className="waitlist-field">
      <label htmlFor={`wl-${name}`}>{label}{name === "city" ? <span> (optional)</span> : null}</label>
      <input id={`wl-${name}`} name={name} type={name === "email" ? "email" : "text"} required={name !== "city"} placeholder={placeholder} maxLength={200} autoComplete={name === "name" ? "name" : name === "email" ? "email" : name === "school" ? "organization" : "address-level2"} aria-invalid={!!errors[name]} aria-describedby={errors[name] ? `wl-${name}-error` : undefined} onInput={() => { setErrors(current => ({ ...current, [name]: "" })); setError(""); }} />
      {errors[name] ? <span className="waitlist-field-error" id={`wl-${name}-error`}>{errors[name]}</span> : null}
    </div>;
  }

  return <dialog ref={dialogRef} id="waitlist-dialog" aria-labelledby="waitlist-title" onClose={onClose}>
    <div className="waitlist-heading"><h2 id="waitlist-title">Join Waitlist</h2><button className="waitlist-close" type="button" onClick={() => dialogRef.current?.close()} aria-label="Close waitlist"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5Q12 11 19 19M19 5Q11 12 5 19" /></svg></button></div>
    {success ? <div ref={successRef} className="waitlist-success" role="status" tabIndex={-1}><h3>You’re on the waitlist, {success.name}.</h3><p>We’ve saved your interest. We’ll contact you at <strong>{success.email}</strong> with updates about Rahat.</p><button className="action hand-outline" type="button" onClick={() => dialogRef.current?.close()}><ButtonOutline />Back to the website</button></div> : <>
      <div id="waitlist-intro"><p className="waitlist-description">Rahat is in development. Leave your details and we’ll let you know when your school can try it.</p><p className="waitlist-required">All fields are required except city.</p></div>
      <form ref={formRef} id="waitlist-form" noValidate onSubmit={submit} onFocus={() => setStarted(true)} aria-busy={pending}>
        <fieldset className="waitlist-fields" disabled={pending}>
          <div className="waitlist-pair">{field("name", "Your name", "Priya Sharma")}<div className="waitlist-field"><label htmlFor="wl-role">Your role</label><select id="wl-role" name="role" defaultValue="" aria-invalid={!!errors.role} aria-describedby={errors.role ? "wl-role-error" : undefined} onChange={() => setErrors(current => ({ ...current, role: "" }))}><option value="" disabled>Select your role</option>{WAITLIST_ROLES.map(role => <option key={role}>{role}</option>)}</select>{errors.role ? <span className="waitlist-field-error" id="wl-role-error">{errors.role}</span> : null}</div></div>
          {field("email", "Email", "priya@school.edu.in")}
          <div className="waitlist-pair">{field("school", "School", "Greenfield Public School")}{field("city", "City", "Delhi")}</div>
        </fieldset>
        {robotCheckSiteKey && started ? <RobotCheck ref={robotCheck} siteKey={robotCheckSiteKey} /> : null}
        {error ? <p className="waitlist-form-error" role="alert">{error}</p> : null}
        <div className="waitlist-submit"><p className="waitlist-note">We’ll only contact you about Rahat and your place on the waitlist.</p><button className="action hand-outline" disabled={pending} type="submit"><ButtonOutline /><span>{pending ? "Joining…" : "Join Waitlist"}</span></button></div>
      </form>
    </>}
  </dialog>;
}
