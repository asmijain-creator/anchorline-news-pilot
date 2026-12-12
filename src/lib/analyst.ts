// Asks Gemini which news items are strong enough reasons to buy.
import { Rules } from "./config";
import { Snapshot, snapshotChangePct, snapshotPrice } from "./alpaca";
import { SourceTrust, Trade } from "./db";
import { geminiJSON } from "./gemini";
import { NewsItem } from "./news";
import { trustScore } from "./trust";

export interface Pick {
  item: number;
  symbol: string;
  action: "buy" | "skip";
  confidence: number;
  eventType: string;
  reason: string;
  risk: string;
}

export interface Analysis {
  picks: Pick[];
  marketNote: string;
}

const SYSTEM = `You are the pre-market analyst of Anchorline Capital's autonomous news-driven pilot. It trades US stocks LONG ONLY in a paper account and every position is sold within a few trading days, so you look for short-term (1-3 day) upside caused by a specific, fresh, company-specific news event.
Good reasons: earnings beat with raised guidance, FDA/regulatory approval, large new contract or partnership with named counterparty and size, being acquired (only if the stock still trades meaningfully below the offer), new buyback/dividend increase, major index inclusion, clearly material positive 8-K events.
Bad reasons (skip): vague commentary, market roundups, analyst price-target chatter alone, stocks that already jumped a lot today (priced in), tiny illiquid companies, dilutive offerings, negative news (we cannot short), events older than ~1 day, and anything you cannot tie to a concrete fact in the item.
A trade without a good reason is worse than no trade. Most items should be skipped. Be calibrated: confidence 0.8+ only for unusually clear, material catalysts.
Each "reason" must be 2-3 plain-English sentences a family-office committee can check: name the event, the concrete fact from the news, and why it should move the stock in the next 1-3 days. Each "risk" is one sentence on what could go wrong.
Follow every standing instruction from the investment head exactly.
Return JSON: {"picks":[{"item":<index>,"symbol":"TICKER","action":"buy"|"skip","confidence":0-1,"eventType":"short label","reason":"...","risk":"..."}],"marketNote":"one or two sentences summarising today's news flow and why you did or did not find trades"}.
Include every "buy", plus up to 8 of the most tempting "skip" items with the reason you skipped them.
"confidence" is ALWAYS your probability that buying this stock now is a good 1-3 day trade (so skipped items get a LOW number, never your certainty about skipping).`;

export async function analyzeNews(input: {
  items: NewsItem[];
  snaps: Record<string, Snapshot>;
  trust: Record<string, SourceTrust>;
  rules: Rules;
  holdings: string[];
  recentClosed: Trade[];
  pacing: string;
}): Promise<Analysis> {
  const now = Date.now();
  const lines = input.items.map((n, i) => {
    const sym = n.symbols.find((s) => input.snaps[s]) ?? n.symbols[0];
    const s = input.snaps[sym];
    const price = snapshotPrice(s);
    const chg = snapshotChangePct(s);
    const ageH = ((now - new Date(n.publishedAt).getTime()) / 36e5).toFixed(1);
    return `[${i}] ${n.symbols.join(",")} | price ${price ? "$" + price.toFixed(2) : "n/a"} | today ${chg !== undefined ? chg.toFixed(1) + "%" : "n/a"} | ${ageH}h ago | source: ${n.source} (trust ${trustScore(input.trust[n.source]).toFixed(2)})\n    ${n.headline}${n.summary ? "\n    " + n.summary.slice(0, 280) : ""}`;
  });
  const lessons = input.recentClosed
    .slice(-12)
    .map((t) => `${t.symbol} ${t.eventType} from ${t.news.source}: ${t.pnlPct?.toFixed(2)}%`)
    .join("; ");
  const prompt = `Standing instructions from the investment head: ${input.rules.strategyNotes.length ? input.rules.strategyNotes.map((s) => `"${s}"`).join("; ") : "none"}
Blocked symbols: ${input.rules.blockedSymbols.join(", ") || "none"}. ${input.rules.allowedSymbols.length ? `Only these symbols are allowed: ${input.rules.allowedSymbols.join(", ")}.` : ""}
Already holding (do not pick): ${input.holdings.join(", ") || "nothing"}.
Skip stocks already up more than ${input.rules.maxChasePct}% today and stocks under $${input.rules.minPrice}.
Pacing: ${input.pacing}
Recent outcomes (learn from them): ${lessons || "no closed trades yet"}

NEWS ITEMS:
${lines.join("\n")}`;
  const res = await geminiJSON<Analysis>(SYSTEM, prompt);
  return {
    picks: (res.picks ?? []).filter((p) => Number.isInteger(p.item) && input.items[p.item]),
    marketNote: res.marketNote ?? "",
  };
}
