import Link from "next/link";
import { notFound } from "next/navigation";
import EquityChart from "@/components/EquityChart";
import Shell from "@/components/Shell";
import { FAMILIES, loadDashboard } from "@/lib/dashboard";
import { pct, usd } from "@/lib/format";
import { fmtDate } from "@/lib/time";

export const dynamic = "force-dynamic";

export default async function Family({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const fam = FAMILIES.find((f) => f.id === id);
  if (!fam) notFound();
  const d = await loadDashboard();
  const s = d.stats;
  const k = fam.share / 100;
  const value = s.equity * k;
  const start = s.start * k;
  const closed = d.trades.filter((t) => t.status === "closed");
  const change = value - start;
  const cashPctNow = (s.cash / s.equity) * 100;
  const verdict =
    `Your family's ${usd(start)} is now ${usd(value)}` +
    (Math.abs(change) < 0.5 ? ", unchanged so far" : `, ${change >= 0 ? "up" : "down"} ${usd(Math.abs(change))}`) +
    `. ${d.positions.length ? `${d.positions.length} ${d.positions.length === 1 ? "company is" : "companies are"} held` : "Nothing is invested right now"}, and ${cashPctNow.toFixed(0)}% is kept safe in cash.`;

  return (
    <Shell active="family" title={`${fam.name} view`} subtitle={`${fam.name} owns ${fam.share}% of the pilot portfolio. Every figure below is your family's share.`} errors={d.errors}>
      <nav className="famnav" aria-label="Choose a family">
        {FAMILIES.map((f) => (
          <Link key={f.id} href={`/family/${f.id}`} className={f.id === id ? "on" : ""} aria-current={f.id === id ? "page" : undefined}>
            {f.name.replace("Family ", "F")} <span>{f.share}%</span>
          </Link>
        ))}
      </nav>
      <p className="verdict">{verdict}</p>
      <div className="tiles">
        <div className="tile">
          <div className="k">Your share today</div>
          <div className="v">{usd(value)}</div>
          <div className="d">started at {usd(start)}</div>
        </div>
        <div className="tile">
          <div className="k">Gain / loss</div>
          <div className={`v ${value - start >= 0 ? "pos" : "neg"}`}>{usd(value - start)}</div>
          <div className="d">{pct(s.totalReturnPct)} since the pilot began</div>
        </div>
        <div className="tile">
          <div className="k">Held in cash</div>
          <div className="v">{usd(s.cash * k)}</div>
          <div className="d">{((s.cash / s.equity) * 100).toFixed(0)}% kept safe in cash</div>
        </div>
      </div>

      <section className="card">
        <h2>Value of your share</h2>
        <EquityChart points={d.history} baseline={s.start} scale={k} label="Your family's share" />
      </section>

      <div className="grid2">
        <section className="card">
          <h2>What your share holds now</h2>
          <table>
            <thead>
              <tr>
                <th>Company</th>
                <th className="num">Your part</th>
                <th className="num">Change</th>
              </tr>
            </thead>
            <tbody>
              {d.positions.length === 0 && (
                <tr>
                  <td colSpan={3} className="small">
                    All in cash right now.
                  </td>
                </tr>
              )}
              {d.positions.map((p) => (
                <tr key={p.symbol}>
                  <td>{p.symbol}</td>
                  <td className="num">{usd(Number(p.market_value) * k)}</td>
                  <td className={`num ${Number(p.unrealized_pl) >= 0 ? "pos" : "neg"}`}>{pct(Number(p.unrealized_plpc) * 100)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <section className="card">
          <h2>Recently completed trades</h2>
          <table>
            <thead>
              <tr>
                <th>Company</th>
                <th>Why it was bought</th>
                <th className="num">Your result</th>
              </tr>
            </thead>
            <tbody>
              {closed.length === 0 && (
                <tr>
                  <td colSpan={3} className="small">
                    No completed trades yet.
                  </td>
                </tr>
              )}
              {closed.slice(0, 12).map((t) => (
                <tr key={t.id}>
                  <td>
                    {t.symbol}
                    <div className="small">{t.closedDate ? fmtDate(t.closedDate) : ""}</div>
                  </td>
                  <td className="small">{t.eventType}</td>
                  <td className={`num ${(t.pnl ?? 0) >= 0 ? "pos" : "neg"}`}>{usd((t.pnl ?? 0) * k, 2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
      <p className="small">
        How it works: each evening an AI system reads company news and regulator filings, buys only on a specific news event, never puts more than {d.rules.maxPositionPct}% in one company, and
        sells within {d.rules.maxHoldDays} trading days.</p>
    </Shell>
  );
}
