// Marketing hero — "Back to teaching" direction. Server component.

type IconName =
  | "users"
  | "marks"
  | "attendance"
  | "results"
  | "fees"
  | "remarks"
  | "documents"
  | "exports";

// Hairline icons (Lucide language, 24-grid) for the connected-record strip.
// Path data copied verbatim from the design handoff (app.jsx ICONS).
const ICONS: Record<IconName, React.ReactNode> = {
  users: (
    <>
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </>
  ),
  marks: (
    <>
      <rect width="8" height="4" x="8" y="2" rx="1" ry="1" />
      <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
      <path d="m9 14 2 2 4-4" />
    </>
  ),
  attendance: (
    <>
      <path d="M8 2v4" />
      <path d="M16 2v4" />
      <rect width="18" height="18" x="3" y="4" rx="2" />
      <path d="M3 10h18" />
      <path d="m9 16 2 2 4-4" />
    </>
  ),
  results: (
    <>
      <path d="M3 3v18h18" />
      <path d="M18 17V9" />
      <path d="M13 17V5" />
      <path d="M8 17v-3" />
    </>
  ),
  fees: (
    <>
      <path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4" />
      <path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4" />
      <path d="M18 12a2 2 0 0 0 0 4h4v-4Z" />
    </>
  ),
  remarks: <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />,
  documents: (
    <>
      <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7z" />
      <path d="M14 2v4a2 2 0 0 0 2 2h4" />
      <path d="M16 13H8" />
      <path d="M16 17H8" />
      <path d="M10 9H8" />
    </>
  ),
  exports: (
    <>
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="7 10 12 15 17 10" />
      <line x1="12" x2="12" y1="15" y2="3" />
    </>
  ),
};

function Icon({ name }: { name: IconName }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {ICONS[name]}
    </svg>
  );
}

const RECORD: { name: IconName; label: string }[] = [
  { name: "users", label: "Students" },
  { name: "marks", label: "Marks" },
  { name: "attendance", label: "Attendance" },
  { name: "results", label: "Results" },
  { name: "fees", label: "Fees" },
  { name: "remarks", label: "Remarks" },
  { name: "documents", label: "Documents" },
  { name: "exports", label: "Exports" },
];

export default function Hero() {
  return (
    <header className="hero" id="hero">
      <div className="wrap">
        <p className="eyebrow r-rise" style={{ animationDelay: "0.05s" }}>
          An AI native operating system for Indian schools{/* brand-ai-allow: founder-approved positioning, verbatim from the design copy */}
        </p>

        <h1 className="display r-rise" style={{ animationDelay: "0.14s" }}>
          So teachers can get back to{" "}
          <span style={{ whiteSpace: "nowrap" }}>
            <span className="uline">teaching</span>.
          </span>
        </h1>

        <p className="lede hero-sub r-rise" style={{ animationDelay: "0.26s" }}>
          Rahat is the one system a school runs on. Every student, teacher and
          staff member becomes a single connected record. Enter it once. Never
          enter it again.
        </p>

        <div className="hero-cta r-rise" style={{ animationDelay: "0.38s" }}>
          <a href="#waitlist" className="btn btn-primary">
            Join the waitlist
          </a>
          <span className="hero-micro">Early access for schools · book a demo</span>
        </div>

        <div className="hero-ticker r-rise" style={{ animationDelay: "0.5s" }}>
          <p className="label">One connected record</p>
          <div className="rbrow">
            {RECORD.map((x) => (
              <span className="rb" key={x.name}>
                <span className="ic">
                  <Icon name={x.name} />
                </span>
                {x.label}
              </span>
            ))}
          </div>
        </div>
      </div>
    </header>
  );
}
