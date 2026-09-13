export default function Header() {
  return (
    <nav className="nav">
      <div className="wrap nav-in">
        <a className="wordmark" href="#top">
          Rahat<span className="deva">राहत</span>
        </a>
        <div className="nav-links">
          <a href="#problem">The problem</a>
          <a href="#solution">The solution</a>
          <a href="#why-now">Why now</a>
          <a href="#vision">Vision</a>
        </div>
        <div className="nav-cta">
          <a href="#waitlist" className="btn btn-primary btn-sm">
            Join the waitlist
          </a>
        </div>
      </div>
    </nav>
  );
}
