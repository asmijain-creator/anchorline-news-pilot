import Link from "next/link";
import Shell from "@/components/Shell";
import { loadDashboard } from "@/lib/dashboard";
import { pct, usd } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function Home() {
  const d = await loadDashboard();
  const s = d.stats;
  return (
    <Shell active="" title="News-Driven Pilot" subtitle={`Autonomous paper-trading pilot, ${d.pilot.start} to ${d.pilot.end}`} errors={d.errors}>
      <div className="tiles">
        <div className="tile">
          <div className="k">Portfolio</div>
          <div className="v">{usd(s.equity)}</div>
          <div className={`d ${s.totalReturnPct >= 0 ? "pos" : "neg"}`}>{pct(s.totalReturnPct)} since start</div>
        </div>
        <div className="tile">
          <div className="k">Completed trades</div>
          <div className="v">
            {s.completed} / {s.target}
          </div>
          <div className="d">{s.open} open now</div>
        </div>
      </div>
      <div className="roles">
        <Link href="/karthik">
          <h3>Investment head (Karthik)</h3>
          <p>Every trade with its reason and news source, skipped ideas, source trust, emails, rule changes and the daily running cost.</p>
        </Link>
        <Link href="/family/01">
          <h3>Client family view</h3>
          <p>One family&apos;s share of the portfolio: its value, gains and current holdings, in plain language.</p>
        </Link>
        <Link href="/owner">
          <h3>Owner summary (Mr Anand)</h3>
          <p>How the portfolio is doing overall, at a glance.</p>
        </Link>
      </div>
    </Shell>
  );
}
