import Link from "next/link";

export default function Shell({ active, title, subtitle, errors = [], children }: { active: string; title: string; subtitle?: string; errors?: string[]; children: React.ReactNode }) {
  const nav = [
    ["/karthik", "Investment head", "karthik"],
    ["/family/01", "Family view", "family"],
    ["/owner", "Owner summary", "owner"],
  ];
  return (
    <div className="wrap">
      <header className="top">
        <div>
          <h1>
            <Link href="/" style={{ textDecoration: "none", color: "inherit" }}>
              Anchorline Capital
            </Link>{" "}
            · {title}
          </h1>
          {subtitle && <div className="sub">{subtitle}</div>}
        </div>
        <nav>
          {nav.map(([href, label, key]) => (
            <Link key={href} href={href} className={active === key ? "active" : ""}>
              {label}
            </Link>
          ))}
        </nav>
      </header>
      {errors.map((e) => (
        <div key={e} className="banner">
          {e}
        </div>
      ))}
      {children}
      <footer>Paper trading only: an Alpaca paper account with pretend money at real prices. A learning exercise, not investment advice.</footer>
    </div>
  );
}
