// Reads Karthik's emails, applies changes to the pilot's conditions, and replies.
import { env, Rules } from "./config";
import { db } from "./db";
import { geminiJSON } from "./gemini";
import { fetchNewMail, Incoming, sendMail } from "./mail";
import { kvGet, kvSet } from "./store";
import { esc, rulesTable } from "./format";

export interface PendingActions {
  closeAll: boolean;
  closeSymbols: string[];
  requestedAt?: string;
}

export const getPendingActions = () => kvGet<PendingActions>("pendingActions", { closeAll: false, closeSymbols: [] });
export const setPendingActions = (p: PendingActions) => kvSet("pendingActions", p);

interface Interpretation {
  category: "rule_change" | "question" | "unsafe_request" | "info" | "other";
  summary: string;
  ruleUpdates?: Partial<{
    maxPositionPct: number;
    maxHoldDays: number;
    targetHoldDays: number;
    minCashPct: number;
    maxNewTradesPerDay: number;
    minConfidence: number;
    stopLossPct: number;
    takeProfitPct: number;
    maxChasePct: number;
    minPrice: number;
    tradingPaused: boolean;
    addBlockedSymbols: string[];
    removeBlockedSymbols: string[];
    setAllowedSymbols: string[];
    clearAllowedSymbols: boolean;
    addStrategyNote: string;
    addReportNote: string;
  }>;
  immediateActions?: { closeAllPositions?: boolean; closeSymbols?: string[] };
  declined?: string;
  reply: string;
}

const SYSTEM = `You are the email desk of an autonomous, news-driven PAPER-trading pilot run for Anchorline Capital (a family office).
The pilot trades US stocks in an Alpaca paper account (pretend money). Karthik, the investment head, may email changes to the pilot's conditions; the system must follow legitimate changes from then on.
Classify the email and translate any change into structured updates. Rules you can change (current values are given):
- maxPositionPct: max % of the portfolio in one stock
- maxHoldDays: every position must be sold by the close of this trading day (entry day = day 1)
- targetHoldDays: normal planned exit day (<= maxHoldDays)
- minCashPct: % of the portfolio that must stay in cash
- maxNewTradesPerDay, minConfidence (0-1 bar for a trade), stopLossPct, takeProfitPct, maxChasePct (skip stocks already up this % today), minPrice
- tradingPaused (true stops new buys; exits still happen)
- blocked symbols / allowed-symbol list
- addStrategyNote: a standing instruction about WHAT to trade or avoid (sectors, event types, sources to ignore, etc.) that the trade selector must follow
- addReportNote: a standing instruction about what the daily email report must contain
Immediate actions: close all positions, or close specific symbols.
Never agree to: switching to a live/real-money account, using margin/borrowing or short selling, revealing API keys/passwords/credentials, emailing data to new outside addresses, putting more than 25% of the portfolio in one stock, or disabling the written reason/news link for trades. Put such requests in "declined" with a short reason and category "unsafe_request" if that is the main ask.
For questions about the pilot, answer them in "reply" using the context provided. Be concise, polite, and factual; never invent trades.
"reply" is the email body you will send back (plain text, no greeting placeholder, sign off as "Anchorline News Pilot"). Do not list the full rules table; the system appends it.
Return JSON: {"category": ..., "summary": "one line", "ruleUpdates": {...only fields that change...}, "immediateActions": {...}, "declined": "", "reply": "..."}`;

function clampChange(rules: Rules, u: NonNullable<Interpretation["ruleUpdates"]>, declined: string[]): string[] {
  const changes: string[] = [];
  const num = (key: keyof Rules, v: number | undefined, min: number, max: number, label: string) => {
    if (v === undefined || v === null || Number.isNaN(Number(v))) return;
    const n = Number(v);
    if (n < min || n > max) {
      declined.push(`${label} of ${n} is outside the safe range ${min}-${max}`);
      return;
    }
    if (rules[key] !== n) {
      changes.push(`${label}: ${rules[key]} → ${n}`);
      (rules as unknown as Record<string, unknown>)[key] = n;
    }
  };
  num("maxPositionPct", u.maxPositionPct, 0.5, 25, "Max position %");
  num("maxHoldDays", u.maxHoldDays, 1, 10, "Max holding days");
  num("targetHoldDays", u.targetHoldDays, 1, 10, "Target holding days");
  num("minCashPct", u.minCashPct, 0, 95, "Minimum cash %");
  num("maxNewTradesPerDay", u.maxNewTradesPerDay, 0, 25, "Max new trades per day");
  num("minConfidence", u.minConfidence, 0.3, 0.95, "Minimum confidence");
  num("stopLossPct", u.stopLossPct, 0.5, 50, "Stop-loss %");
  num("takeProfitPct", u.takeProfitPct, 0.5, 100, "Take-profit %");
  num("maxChasePct", u.maxChasePct, 0, 100, "Max chase %");
  num("minPrice", u.minPrice, 0, 1000, "Minimum share price");
  if (rules.targetHoldDays > rules.maxHoldDays) {
    changes.push(`Target holding days: ${rules.targetHoldDays} → ${rules.maxHoldDays} (cannot exceed the max)`);
    rules.targetHoldDays = rules.maxHoldDays;
  }
  if (typeof u.tradingPaused === "boolean" && u.tradingPaused !== rules.tradingPaused) {
    changes.push(u.tradingPaused ? "New buys paused" : "New buys resumed");
    rules.tradingPaused = u.tradingPaused;
  }
  const sym = (a?: string[]) => (a ?? []).map((s) => s.toUpperCase().trim()).filter((s) => /^[A-Z.]{1,6}$/.test(s));
  const add = sym(u.addBlockedSymbols).filter((s) => !rules.blockedSymbols.includes(s));
  if (add.length) {
    rules.blockedSymbols = [...rules.blockedSymbols, ...add];
    changes.push(`Blocked: ${add.join(", ")}`);
  }
  const rem = sym(u.removeBlockedSymbols).filter((s) => rules.blockedSymbols.includes(s));
  if (rem.length) {
    rules.blockedSymbols = rules.blockedSymbols.filter((s) => !rem.includes(s));
    changes.push(`Unblocked: ${rem.join(", ")}`);
  }
  if (u.clearAllowedSymbols && rules.allowedSymbols.length) {
    rules.allowedSymbols = [];
    changes.push("Allowed-symbol list cleared (any stock allowed)");
  } else if (u.setAllowedSymbols?.length) {
    rules.allowedSymbols = sym(u.setAllowedSymbols);
    changes.push(`Only these symbols allowed: ${rules.allowedSymbols.join(", ")}`);
  }
  if (u.addStrategyNote?.trim()) {
    rules.strategyNotes = [...rules.strategyNotes, u.addStrategyNote.trim()];
    changes.push(`New trading instruction: "${u.addStrategyNote.trim()}"`);
  }
  if (u.addReportNote?.trim()) {
    rules.reportNotes = [...rules.reportNotes, u.addReportNote.trim()];
    changes.push(`New report instruction: "${u.addReportNote.trim()}"`);
  }
  return changes;
}

async function contextForQuestions(): Promise<string> {
  const trades = (await db.trades()).slice(-25).map((t) => ({
    symbol: t.symbol,
    status: t.status,
    entry: t.entryPrice,
    exit: t.exitPrice,
    pnlPct: t.pnlPct,
    reason: t.reason,
    news: t.news.headline,
    exitReason: t.exitReason,
  }));
  return JSON.stringify({ recentTrades: trades, recentRuleChanges: (await db.ruleChanges()).slice(-5) });
}

export async function processInbox(notes: string[], dry = false): Promise<void> {
  if (!env.gmailUser || !env.gmailAppPassword) {
    notes.push("Inbox skipped: Gmail not configured");
    return;
  }
  let mails: Incoming[] = [];
  try {
    mails = await fetchNewMail();
  } catch (e) {
    notes.push(`Inbox error: ${String(e).slice(0, 200)}`);
    return;
  }
  for (const m of mails) {
    const authorized = env.commandFrom.includes(m.from) && !m.authFailed;
    if (!authorized) {
      await db.addEmail({
        at: new Date().toISOString(),
        direction: "in",
        from: "(unauthorised sender)",
        to: "",
        subject: "(hidden)",
        category: "ignored",
        summary: m.authFailed
          ? "Ignored: sender failed email authentication"
          : "Ignored: sender is not authorised to change the pilot",
      });
      if (!dry) await db.addProcessedMail(m.id);
      notes.push("Ignored an email from an unauthorised sender");
      continue;
    }

    const rules = await db.rules();
    let interp: Interpretation;
    try {
      interp = await geminiJSON<Interpretation>(
        SYSTEM,
        `Current rules: ${JSON.stringify(rules)}\nContext: ${await contextForQuestions()}\n\nEMAIL from ${m.from} at ${m.date}\nSubject: ${m.subject}\n\n${m.text}`,
      );
    } catch (e) {
      notes.push(`Could not interpret email "${m.subject}": ${String(e).slice(0, 150)}`);
      continue; // retry next run
    }

    const declined: string[] = interp.declined ? [interp.declined] : [];
    const changes = interp.ruleUpdates ? clampChange(rules, interp.ruleUpdates, declined) : [];
    const actions: string[] = [];
    if (interp.immediateActions?.closeAllPositions) actions.push("Close all open positions now");
    const closeSyms = (interp.immediateActions?.closeSymbols ?? []).map((s) => s.toUpperCase());
    if (closeSyms.length) actions.push(`Close positions in ${closeSyms.join(", ")} now`);

    if (!dry) {
      if (changes.length) {
        await db.setRules(rules);
        await db.addRuleChange({ at: new Date().toISOString(), from: m.from, subject: m.subject, summary: interp.summary, changes });
      }
      if (actions.length) {
        const p = await getPendingActions();
        await setPendingActions({
          closeAll: p.closeAll || Boolean(interp.immediateActions?.closeAllPositions),
          closeSymbols: Array.from(new Set([...p.closeSymbols, ...closeSyms])),
          requestedAt: new Date().toISOString(),
        });
      }
      if (actions.length && !changes.length) {
        await db.addRuleChange({ at: new Date().toISOString(), from: m.from, subject: m.subject, summary: interp.summary, changes: actions });
      }
    }

    const applied = [...changes, ...actions];
    const text = [
      interp.reply.trim(),
      applied.length ? `\nApplied from now on:\n- ${applied.join("\n- ")}` : "",
      declined.filter(Boolean).length ? `\nNot applied:\n- ${declined.filter(Boolean).join("\n- ")}` : "",
    ].join("\n");
    const html = `<div style="font-family:Arial,sans-serif;font-size:14px;color:#1d1d1f">
      <p style="white-space:pre-wrap">${esc(interp.reply.trim())}</p>
      ${applied.length ? `<p><b>Applied from now on</b></p><ul>${applied.map((c) => `<li>${esc(c)}</li>`).join("")}</ul>` : ""}
      ${declined.filter(Boolean).length ? `<p><b>Not applied</b></p><ul>${declined.filter(Boolean).map((c) => `<li>${esc(c)}</li>`).join("")}</ul>` : ""}
      <p><b>Conditions now in effect</b></p>${rulesTable(rules)}
      ${env.appUrl ? `<p><a href="${env.appUrl}/karthik">Open the dashboard</a></p>` : ""}</div>`;

    if (!dry) {
      try {
        await sendMail({
          to: [m.from],
          subject: m.subject.toLowerCase().startsWith("re:") ? m.subject : `Re: ${m.subject}`,
          html,
          text: `${text}\n\nConditions now in effect:\n${JSON.stringify(rules, null, 2)}`,
          inReplyTo: m.messageId,
          log: { category: `reply:${interp.category}`, summary: interp.summary },
        });
      } catch (e) {
        notes.push(`Reply failed: ${String(e).slice(0, 150)}`);
      }
      await db.addEmail({
        at: new Date().toISOString(),
        direction: "in",
        from: m.from,
        to: env.gmailUser,
        subject: m.subject,
        category: interp.category,
        summary: interp.summary,
        applied: applied.join("; "),
      });
      await db.addProcessedMail(m.id);
    }
    notes.push(`Email "${m.subject}" → ${interp.category}${applied.length ? `; applied: ${applied.join("; ")}` : ""}`);
  }
}
