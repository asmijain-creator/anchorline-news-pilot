import Link from "next/link";
import EquityChart from "@/components/EquityChart";
import Shell from "@/components/Shell";
import { loadDashboard } from "@/lib/dashboard";
import { pct, usd } from "@/lib/format";
import { fmtDate, fmtIST } from "@/lib/time";

export const dynamic = "force-dynamic";

interface FeedItem {
  at: string;
  ava: string;
  color: string;
  title: string;
  tag: string;
  msg: string;
}

function Kept({ ok }: { ok: boolean }) {
  return (
    <div className="ok" style={ok ? undefined : { color: "var(--warn)" }}>
      ● {ok ? "Kept" : "Being corrected now"}
    </div>
  );
}

export default async function Home() {
  const d = await loadDashboard();
  const s = d.stats;
  const lastRun = d.runs[0];
  const live = Boolean(lastRun && Date.now() - new Date(lastRun.at).getTime() < 30 * 60 * 1000);
  const largest = d.positions.length ? Math.max(...d.positions.map((p) => (Number(p.market_value) / s.equity) * 100)) : 0;
  const cashPct = (s.cash / s.equity) * 100;
  const progress = Math.min(100, (s.completed / Math.max(1, s.target)) * 100);

  // Activity feed: the latest trades, condition changes and reports, newest first.
  const feed: FeedItem[] = [];
  for (const t of d.trades.slice(0, 12)) {
    if (t.status === "cancelled") continue;
    const at = t.closedAt ?? t.openedAt ?? t.createdAt;
    const title =
      t.status === "closed" ? `Sold ${t.symbol}` : t.status === "planned" ? `Planned ${t.symbol}` : t.status === "open" ? `Holding ${t.symbol}` : `Ordering ${t.symbol}`;
    const tag = t.status === "closed" && t.pnlPct !== undefined ? pct(t.pnlPct) : t.eventType;
    const color = t.status === "closed" ? ((t.pnl ?? 0) >= 0 ? "var(--good)" : "var(--bad)") : t.status === "planned" ? "var(--amber)" : "var(--cyan)";
    feed.push({ at, ava: t.symbol.slice(0, 4), color, title, tag, msg: t.status === "closed" ? (t.exitReason ?? t.news.headline) : t.news.headline });
  }
  for (const r of d.ruleChanges.slice(0, 4)) {
    feed.push({ at: r.at, ava: "RULE", color: "var(--pink)", title: "Conditions changed", tag: "by email", msg: r.changes.join("; ") || r.summary });
  }
  for (const e of d.emails.filter((x) => x.direction === "out" && (x.category ?? "").startsWith("report")).slice(0, 3)) {
    feed.push({ at: e.at, ava: "MAIL", color: "#9aa0ff", title: "Daily report sent", tag: "to the committee", msg: e.subject });
  }
  feed.sort((a, b) => b.at.localeCompare(a.at));

  return (
    <Shell active="home" title="Overview" errors={d.errors} hideTopbar>
      <section className="hero">
        <div style={{ position: "relative" }}>
          <span className="eyebrow">
            <span className="chip" style={{ padding: "4px 10px", fontSize: 11, letterSpacing: 0, textTransform: "none" }}>
              <span className={`dot ${live ? "" : "off"}`} />
              {live ? "Live now" : "Standing by"}
            </span>
            Anchorline Capital · {fmtDate(d.pilot.start)} – {fmtDate(d.pilot.end)}
          </span>
          <h1>
            Every trade starts <br />
            with <span className="grad">a headline.</span>
          </h1>
          <p className="lead">
            An autonomous system reads market news around the clock. It buys only when a specific event gives it a clear reason, never puts more than{" "}
            {d.rules.maxPositionPct}% in one stock, sells within {d.rules.maxHoldDays} trading days, and writes down <b>why</b> for every decision, with
            the news link to prove it.
          </p>
          <div className="ctas">
            <Link href="/karthik" className="btn primary">
              See every trade and its reason →
            </Link>
            <Link href="/owner" className="btn">
              Owner summary
            </Link>
          </div>
        </div>
        <div className="hero-stats">
          <div className="tiles">
            <div className="tile">
              <div className="k">Portfolio value</div>
              <div className="v">{usd(s.equity)}</div>
              <div className={`d ${s.totalReturnPct >= 0 ? "pos" : "neg"}`}>{pct(s.totalReturnPct)} since start</div>
            </div>
            <div className="tile">
              <div className="k">Today</div>
              <div className={`v ${s.dayReturnPct >= 0 ? "pos" : "neg"}`}>{pct(s.dayReturnPct)}</div>
              <div className="d">{s.open} positions open</div>
            </div>
            <div className="tile" style={{ gridColumn: "1 / -1" }}>
              <div className="k">Completed trades</div>
              <div className="v">
                {s.completed} <span className="small">of {s.target} the committee needs</span>
              </div>
              <div className="bar" aria-label={`${progress.toFixed(0)}% of the target`}>
                <span style={{ width: `${Math.max(progress, 2)}%` }} />
              </div>
              <div className="d" style={{ marginTop: 8 }}>
                {lastRun ? `Last checked the news ${fmtIST(lastRun.at)}` : "Waiting for its first run"}
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="steps" aria-label="How it works">
        <div className="step">
          <div className="n">1</div>
          <h3>Reads the news</h3>
          <p>Company press releases, newswires and SEC filings, checked every 10 minutes.</p>
        </div>
        <div className="step">
          <div className="n">2</div>
          <h3>Judges the event</h3>
          <p>AI scores each headline, weighted by how reliable that source has proven to be.</p>
        </div>
        <div className="step">
          <div className="n">3</div>
          <h3>Trades with guardrails</h3>
          <p>Only clear catalysts pass. Size, cash and holding-time limits are never broken.</p>
        </div>
        <div className="step">
          <div className="n">4</div>
          <h3>Reports and learns</h3>
          <p>A report lands before every US open, and each closed trade updates source trust.</p>
        </div>
      </div>

      <div className="split">
        <section className="card">
          <h2>Portfolio value</h2>
          <EquityChart points={d.history} baseline={s.start} />
        </section>
        <section className="card" aria-label="Latest activity">
          <h2>Latest activity</h2>
          <div className="feed">
            {feed.length === 0 && <div className="empty">Nothing yet. The first trades appear here once the market opens.</div>}
            {feed.slice(0, 6).map((f, i) => (
              <div className="item" key={`${f.at}-${i}`}>
                <div className="ava" style={{ background: f.color }}>
                  {f.ava}
                </div>
                <div>
                  <div className="t">
                    {f.title} <span>· {f.tag}</span>
                  </div>
                  <div className="m">{f.msg}</div>
                  <div className="when">{fmtIST(f.at)}</div>
                </div>
              </div>
            ))}
          </div>
          <Link href="/karthik" className="small">
            View the full trade log →
          </Link>
        </section>
      </div>

      <div className="section-title">The rules it never breaks</div>
      <div className="rules-grid">
        <div className="rule">
          <div className="k">Per stock</div>
          <div className="v">≤ {d.rules.maxPositionPct}%</div>
          <div className="d">Largest holding now: {largest ? `${largest.toFixed(1)}%` : "none held"}</div>
          <Kept ok={largest <= d.rules.maxPositionPct} />
        </div>
        <div className="rule">
          <div className="k">Cash floor</div>
          <div className="v">≥ {d.rules.minCashPct}%</div>
          <div className="d">In cash now: {cashPct.toFixed(0)}%. It never borrows.</div>
          <Kept ok={cashPct >= d.rules.minCashPct - 0.5} />
        </div>
        <div className="rule">
          <div className="k">Holding time</div>
          <div className="v">≤ {d.rules.maxHoldDays} days</div>
          <div className="d">Every position is sold within {d.rules.maxHoldDays} trading days.</div>
          <Kept ok />
        </div>
        <div className="rule">
          <div className="k">No reason, no trade</div>
          <div className="v">100%</div>
          <div className="d">Every trade carries a written reason and its news link.</div>
          <Kept ok />
        </div>
      </div>

      <div className="section-title">Choose your view</div>
      <div className="roles">
        <Link href="/karthik">
          <h3>Investment head</h3>
          <p>Every trade with its reason and source, skipped ideas, source trust, emails, rule changes and the daily running cost.</p>
          <span className="go">Open →</span>
        </Link>
        <Link href="/family/01">
          <h3>Client family</h3>
          <p>One family&apos;s share of the portfolio: its value, gains and holdings, in plain language.</p>
          <span className="go">Open →</span>
        </Link>
        <Link href="/owner">
          <h3>Owner summary</h3>
          <p>How the portfolio is doing overall, at a glance, for Mr Anand.</p>
          <span className="go">Open →</span>
        </Link>
      </div>
    </Shell>
  );
}
