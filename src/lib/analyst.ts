// Asks Gemini which news items are strong enough reasons to buy.
import { Rules } from "./config";
import { Snapshot, snapshotChangePct, snapshotPrice } from "./alpaca";
import { SourceTrust, Trade } from "./db";
import { geminiJSON } from "./gemini";
import { NewsItem } from "./news";
import { trustScore } from "./trust";
import { CriterionKey, RubricResult, rubricPrompt, scoreRubric } from "./rubric";

export interface Pick {
  item: number;
  symbol: string;
  scores: Partial<Record<CriterionKey, number>>;
  dealbreaker?: string;
  rubric: RubricResult;
  confidence: number; // the rubric total (0-1), computed in code
  eventType: string;
  reason: string;
  risk: string;
}

export interface Analysis {
  picks: Pick[];
  marketNote: string;
}

const SYSTEM = `You are the pre-market analyst of Anchorline Capital's autonomous news-driven pilot. It trades US stocks LONG ONLY in a paper account and every position is sold within a few trading days, so you look for short-term (1-3 day) upside caused by a specific, fresh, company-specific news event.
You do not decide trades. You SCORE each promising item against a fixed rubric; the system computes the total and applies the bar, so score each criterion honestly and independently, as an analyst would.

RUBRIC (score each 0-5, whole numbers; use 1, 2 and 4 for in-between cases):
${rubricPrompt()}
(Freshness is measured separately by the system from the publish time; do not score it.)
Each item lists its tickers with the broker's official company name ("CAI = Caris Life Sciences, Inc."). Trust that name: call a ticker misattributed only if the news is clearly about a different company than the one named.

DEALBREAKERS: put a short phrase in "dealbreaker" (and the item will not be traded, whatever its scores) if the news is negative or neutral for the stock (we cannot short), a dilutive share offering, a rehash of older news, about a different company than the ticker (wrong or misattributed ticker), a penny-stock promotion, or impossible to tie to a concrete fact. Otherwise leave it empty.
Guidance: earnings beats with raised guidance, regulatory approvals, large named contracts, buyouts still trading well below the offer, new buybacks/dividend increases and index inclusions can score high on materiality; analyst price-target chatter, market roundups and vague commentary score low. Most items deserve low scores. Talks, interest, exploring options, "potential" deals and early trial milestones are not concrete facts (specificity 2 or less). A 3 on every criterion is an average item and should not be enough to trade, so do not inflate scores.
Each "reason" must be 2-3 plain-English sentences a family-office committee can check: name the event, the concrete fact from the news, and why it should (or should not) move the stock in the next 1-3 days. Each "risk" is one sentence on what could go wrong.
Follow every standing instruction from the investment head exactly: if an item goes against one, set a dealbreaker naming the instruction.
Return JSON: {"picks":[{"item":<index>,"symbol":"TICKER","scores":{"materiality":0-5,"specificity":0-5,"notPricedIn":0-5,"tradability":0-5},"dealbreaker":"","eventType":"short label","reason":"...","risk":"..."}],"marketNote":"one or two sentences summarising today's news flow and why it did or did not contain strong catalysts"}.
Include up to 15 picks: every item with a plausible positive company-specific catalyst, plus the most tempting items you would reject (with their dealbreaker or low scores). Leave out obvious noise.`;

export async function analyzeNews(input: {
  items: NewsItem[];
  snaps: Record<string, Snapshot>;
  trust: Record<string, SourceTrust>;
  rules: Rules;
  holdings: string[];
  recentClosed: Trade[];
  pacing: string;
  companyNames?: Record<string, string>;
}): Promise<Analysis> {
  const now = Date.now();
  const lines = input.items.map((n, i) => {
    const sym = n.symbols.find((s) => input.snaps[s]) ?? n.symbols[0];
    const s = input.snaps[sym];
    const price = snapshotPrice(s);
    const chg = snapshotChangePct(s);
    const ageH = ((now - new Date(n.publishedAt).getTime()) / 36e5).toFixed(1);
    const names = n.symbols.map((x) => `${x}${input.companyNames?.[x] ? ` = ${input.companyNames[x]}` : ""}`).join(", ");
    return `[${i}] ${names} | price ${price ? "$" + price.toFixed(2) : "n/a"} | today ${chg !== undefined ? chg.toFixed(1) + "%" : "n/a"} | ${ageH}h ago | source: ${n.source} (trust ${trustScore(input.trust[n.source]).toFixed(2)})\n    ${n.headline}${n.summary ? "\n    " + n.summary.slice(0, 280) : ""}`;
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
  const res = await geminiJSON<{ picks?: Omit<Pick, "rubric" | "confidence">[]; marketNote?: string }>(SYSTEM, prompt);
  const picks: Pick[] = (res.picks ?? [])
    .filter((p) => Number.isInteger(p.item) && input.items[p.item])
    .map((p) => {
      const ageH = (now - new Date(input.items[p.item].publishedAt).getTime()) / 36e5;
      const rubric = scoreRubric(p.scores ?? {}, ageH, p.dealbreaker);
      return { ...p, scores: p.scores ?? {}, rubric, confidence: rubric.total };
    });
  return { picks, marketNote: res.marketNote ?? "" };
}
