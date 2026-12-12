// Source trust: a Beta(2,2) score per source that moves after every closed trade.
import { db, SourceTrust, Trade } from "./db";

export function trustScore(t?: SourceTrust): number {
  if (!t) return 0.5;
  return t.alpha / (t.alpha + t.beta);
}

/** Multiplier applied to the model's confidence: 0.6 (distrusted) .. 1.0 (neutral) .. 1.4 (trusted). */
export function trustMultiplier(score: number): number {
  return 0.6 + 0.8 * score;
}

export async function learnFromTrade(trade: Trade): Promise<string> {
  const trust = await db.trust();
  const key = trade.news.source;
  const t = trust[key] ?? { source: key, alpha: 2, beta: 2, trades: 0, wins: 0, losses: 0, sumReturnPct: 0 };
  const before = trustScore(t);
  const r = trade.pnlPct ?? 0;
  t.trades += 1;
  t.sumReturnPct += r;
  if (r > 0.2) {
    t.wins += 1;
    t.alpha += 1 + Math.min(1, r / 5); // bigger wins count a little more
  } else if (r < -0.2) {
    t.losses += 1;
    t.beta += 1 + Math.min(1, -r / 5);
  } else {
    t.alpha += 0.5;
    t.beta += 0.5;
  }
  trust[key] = t;
  await db.setTrust(trust);
  const after = trustScore(t);
  const dir = after > before + 0.005 ? "raised" : after < before - 0.005 ? "lowered" : "kept";
  return `${r >= 0 ? "Gain" : "Loss"} of ${r.toFixed(2)}% on a ${trade.eventType || "news"} signal from ${key}; trust in this source ${dir} from ${before.toFixed(2)} to ${after.toFixed(2)} (${t.wins}W/${t.losses}L).`;
}
