import Link from "next/link";

const icons: Record<string, React.ReactNode> = {
  home: <path d="M3 11.5 12 4l9 7.5M5.5 9.5V20h13V9.5" />,
  karthik: <path d="M4 19h16M7 16V10m5 6V6m5 10v-4" />,
  family: <path d="M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm8 1a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM2.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5M14 14.5c.6-.3 1.3-.5 2-.5 2.3 0 4 1.5 4.5 4.5" />,
  audit: <path d="M9 4h6l1 2h3v14H5V6h3l1-2Zm-1 9 3 3 5-6" />,
  owner: <path d="M4 12a8 8 0 1 0 8-8v8H4Zm11-8.5A8 8 0 0 1 20.5 9H15V3.5Z" />,
};

function Icon({ name }: { name: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {icons[name]}
    </svg>
  );
}

export default function Shell({
  active,
  title,
  subtitle,
  errors = [],
  status,
  hideTopbar = false,
  children,
}: {
  active: string;
  title: string;
  subtitle?: string;
  errors?: string[];
  status?: { live: boolean; text: string };
  hideTopbar?: boolean;
  children: React.ReactNode;
}) {
  const nav = [
    ["/", "Overview", "home"],
    ["/karthik", "Investment head", "karthik"],
    ["/family/01", "Family view", "family"],
    ["/owner", "Owner summary", "owner"],
    ["/audit", "Audit trail", "audit"],
  ];
  return (
    <div className="app">
      <aside className="side">
        <Link href="/" className="brand" aria-label="Anchorline Capital home">
          <span className="mark">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#06122e" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <circle cx="12" cy="5" r="2" />
              <path d="M12 7v14M5 13a7 7 0 0 0 14 0M8 10h8" />
            </svg>
          </span>
          <span>
            Anchorline
            <small>News-driven pilot</small>
          </span>
        </Link>
        <nav aria-label="Views">
          <div className="navlabel">Views</div>
          {nav.map(([href, label, key]) => (
            <Link key={href} href={href} className={active === key ? "active" : ""} aria-current={active === key ? "page" : undefined}>
              <Icon name={key} />
              {label}
            </Link>
          ))}
        </nav>
        <div className="side-card">
          <b>Paper trading only</b>
          Pretend money at real market prices, in an Alpaca paper account. A learning exercise, not investment advice.
        </div>
      </aside>
      <main className="main">
        {!hideTopbar && (
          <header className="topbar">
            <div>
              <h1>{title}</h1>
              {subtitle && <div className="sub">{subtitle}</div>}
            </div>
            {status && (
              <span className="chip">
                <span className={`dot ${status.live ? "" : "off"}`} />
                {status.text}
              </span>
            )}
          </header>
        )}
        {errors.map((e) => (
          <div key={e} className="banner">
            {e}
          </div>
        ))}
        {children}
        <footer>Anchorline Capital · News-driven paper-trading pilot · Pretend money, real prices.</footer>
      </main>
    </div>
  );
}
