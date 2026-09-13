// Hairline social icons (Lucide language, 24-grid) — matches the rest of the
// marketing site's iconography (see Hero ICONS).
function SocialIcon({ name }: { name: "linkedin" | "instagram" }) {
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
      {name === "linkedin" ? (
        <>
          <path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z" />
          <rect width="4" height="12" x="2" y="9" />
          <circle cx="4" cy="4" r="2" />
        </>
      ) : (
        <>
          <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
          <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
          <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
        </>
      )}
    </svg>
  );
}

export default function Footer() {
  return (
    <footer className="footer">
      <div className="wrap">
        <div className="footer-top">
          <div>
            <a className="wordmark" href="#top">
              Rahat<span className="deva">राहत</span>
            </a>
            <p className="footer-tag">
              Every Indian teacher&apos;s evening back, by 2031.
            </p>
          </div>
          <div className="footer-meta">
            <a href="mailto:harsh@userahat.com">harsh@userahat.com</a>
            <br />
            <a
              href="https://app.userahat.com"
              target="_blank"
              rel="noreferrer"
            >
              app.userahat.com
            </a>
            <br />
            Delhi, India
            <div className="footer-social">
              <a
                href="https://www.linkedin.com/in/harshsahrawat/"
                target="_blank"
                rel="noreferrer"
                aria-label="Rahat on LinkedIn"
              >
                <SocialIcon name="linkedin" />
              </a>
              <a
                href="https://www.instagram.com/userahat/"
                target="_blank"
                rel="noreferrer"
                aria-label="Rahat on Instagram"
              >
                <SocialIcon name="instagram" />
              </a>
            </div>
          </div>
        </div>
        <div className="footer-bottom">
          <p>Built by Harsh Sahrawat, who grew up inside this problem.</p>
          <p>© 2026 Rahat</p>
        </div>
      </div>
    </footer>
  );
}
