// Collects company news and regulator filings from several public sources.
import { XMLParser } from "fast-xml-parser";
import { alpaca } from "./alpaca";
import { env } from "./config";

export interface NewsItem {
  id: string;
  source: string; // the trust key, e.g. "Business Wire (via Benzinga)" or "SEC 8-K filing"
  headline: string;
  summary: string;
  url: string;
  symbols: string[];
  publishedAt: string;
}

const xml = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@" });
const TICKER = /\((?:NYSE(?: American)?|NASDAQ|Nasdaq|NasdaqGS|NasdaqGM|NasdaqCM|AMEX|Cboe)\s*:\s*([A-Z]{1,5})\)/g;
const NOISE = /(stocks? (?:moving|to watch)|movers|top (?:gainers|losers)|pre-market|premarket|after-hours|mid-day|market wrap|earnings scheduled|options activity|whale|unusual options|short interest|52-week)/i;

function clean(s: unknown): string {
  return String(s ?? "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&[a-z#0-9]+;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeAuthor(a: string): string {
  const x = (a || "").trim();
  if (/business ?wire/i.test(x)) return "Business Wire";
  if (/globe ?newswire/i.test(x)) return "GlobeNewswire";
  if (/pr ?newswire/i.test(x)) return "PR Newswire";
  if (/accesswire|access newswire/i.test(x)) return "ACCESSWIRE";
  return "Benzinga newsroom";
}

async function fromAlpaca(since: Date): Promise<NewsItem[]> {
  const out: NewsItem[] = [];
  let pageToken: string | null = null;
  for (let page = 0; page < 4; page++) {
    const params: Record<string, string> = {
      start: since.toISOString(),
      limit: "50",
      sort: "desc",
      include_content: "false",
    };
    if (pageToken) params.page_token = pageToken;
    const r = await alpaca.news(params);
    for (const n of r.news ?? []) {
      const author = normalizeAuthor(n.author);
      out.push({
        id: `alpaca-${n.id}`,
        source: author === "Benzinga newsroom" ? "Benzinga newsroom" : `${author} (via Benzinga)`,
        headline: clean(n.headline),
        summary: clean(n.summary).slice(0, 400),
        url: n.url,
        symbols: (n.symbols ?? []).filter((s) => /^[A-Z]{1,5}$/.test(s)),
        publishedAt: n.created_at,
      });
    }
    pageToken = r.next_page_token;
    if (!pageToken) break;
  }
  return out;
}

async function fromRss(name: string, feedUrl: string, since: Date): Promise<NewsItem[]> {
  const res = await fetch(feedUrl, { headers: { "User-Agent": "Mozilla/5.0 (AnchorlinePilot news reader)" }, cache: "no-store" });
  if (!res.ok) throw new Error(`${name} RSS ${res.status}`);
  const j = xml.parse(await res.text());
  const items = [j?.rss?.channel?.item ?? []].flat();
  const out: NewsItem[] = [];
  for (const it of items) {
    const title = clean(it.title);
    const desc = clean(it.description);
    const published = new Date(it.pubDate ?? it["dc:date"] ?? Date.now());
    if (published < since) continue;
    const symbols = Array.from(new Set([...`${title} ${desc}`.matchAll(TICKER)].map((m) => m[1])));
    if (!symbols.length) continue;
    const link = typeof it.link === "string" ? it.link : it.link?.["#text"] ?? "";
    out.push({
      id: `${name}-${link}`,
      source: name,
      headline: title,
      summary: desc.slice(0, 400),
      url: link,
      symbols,
      publishedAt: published.toISOString(),
    });
  }
  return out;
}

let tickerMap: Record<string, string> | null = null;
async function cikToTicker(): Promise<Record<string, string>> {
  if (tickerMap) return tickerMap;
  const res = await fetch("https://www.sec.gov/files/company_tickers.json", {
    headers: { "User-Agent": env.secUserAgent },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`SEC tickers ${res.status}`);
  const j = (await res.json()) as Record<string, { cik_str: number; ticker: string }>;
  tickerMap = {};
  for (const v of Object.values(j)) if (!(String(v.cik_str) in tickerMap)) tickerMap[String(v.cik_str)] = v.ticker;
  return tickerMap;
}

async function fromSec(since: Date): Promise<NewsItem[]> {
  if (!env.secUserAgent) return [];
  const res = await fetch(
    "https://www.sec.gov/cgi-bin/browse-edgar?action=getcurrent&type=8-K&company=&dateb=&owner=include&count=100&output=atom",
    { headers: { "User-Agent": env.secUserAgent }, cache: "no-store" },
  );
  if (!res.ok) throw new Error(`SEC feed ${res.status}`);
  const j = xml.parse(await res.text());
  const map = await cikToTicker();
  const entries = [j?.feed?.entry ?? []].flat();
  const out: NewsItem[] = [];
  for (const e of entries) {
    const title = clean(e.title); // "8-K - COMPANY (0000123456) (Filer)"
    const updated = new Date(e.updated);
    if (updated < since) continue;
    const cik = title.match(/\((\d{6,10})\)/)?.[1];
    const ticker = cik ? map[String(Number(cik))] : undefined;
    if (!ticker || !/^[A-Z]{1,5}$/.test(ticker)) continue;
    const summary = clean(e.summary?.["#text"] ?? e.summary).replace(/Filed:.*?AccNo:\s*\S+\s*Size:\s*\S+\s*[KMG]?B\s*/i, "");
    const links = [e.link].flat().filter(Boolean) as { "@href"?: string; "@rel"?: string }[];
    const href = (links.find((l) => l["@rel"] === "alternate") ?? links[0])?.["@href"] ?? "";
    out.push({
      id: `sec-${e.id}`,
      source: "SEC 8-K filing",
      headline: (() => {
        const m = title.match(/^(\S+)\s*-\s*(.*?)\s*\(\d+\)/);
        return m ? `${m[2]} filed a ${m[1]} with the SEC` : title;
      })(),
      summary: summary.slice(0, 400),
      url: href.startsWith("http") ? href : `https://www.sec.gov${href}`,
      symbols: [ticker],
      publishedAt: updated.toISOString(),
    });
  }
  return out;
}

export async function collectNews(since: Date): Promise<{ items: NewsItem[]; errors: string[] }> {
  const errors: string[] = [];
  const tasks: [string, Promise<NewsItem[]>][] = [
    ["Alpaca/Benzinga", fromAlpaca(since)],
    ["PR Newswire", fromRss("PR Newswire", "https://www.prnewswire.com/rss/news-releases-list.rss", since)],
    ["SEC", fromSec(since)],
  ];
  const results = await Promise.allSettled(tasks.map((t) => t[1]));
  const all: NewsItem[] = [];
  results.forEach((r, i) => {
    if (r.status === "fulfilled") all.push(...r.value);
    else errors.push(`${tasks[i][0]}: ${String(r.reason).slice(0, 150)}`);
  });

  // Keep specific company news only; drop roundups and duplicate headlines.
  const seen = new Set<string>();
  const items = all
    .filter((n) => n.symbols.length >= 1 && n.symbols.length <= 3 && n.url && !NOISE.test(n.headline))
    .filter((n) => {
      const key = n.headline.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 80);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  return { items, errors };
}
