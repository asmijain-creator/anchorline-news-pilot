// Checks that a news link will open for a person who clicks it, before a trade relies on it.
import { env } from "./config";

export interface LinkCheck {
  ok: boolean;
  status?: number;
  reason?: string;
}

const BROWSER_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";

async function probe(url: string, method: "HEAD" | "GET"): Promise<number> {
  const ua = /(^|\.)sec\.gov$/i.test(new URL(url).hostname) && env.secUserAgent ? env.secUserAgent : BROWSER_UA;
  const res = await fetch(url, {
    method,
    redirect: "follow",
    headers: { "User-Agent": ua, Accept: "text/html,application/xhtml+xml,*/*" },
    signal: AbortSignal.timeout(8000),
    cache: "no-store",
  });
  if (method === "GET") await res.body?.cancel().catch(() => undefined);
  return res.status;
}

/**
 * A link counts as broken only if it is missing, not a web address, gone (404/410), failing on the server
 * (5xx), or its site cannot be reached. Many news sites refuse automated requests (401/403/429) yet open
 * normally in a browser, so those count as working.
 */
export async function checkLink(url: string | undefined): Promise<LinkCheck> {
  if (!url || !/^https?:\/\//i.test(url)) return { ok: false, reason: "no web link" };
  let status: number;
  try {
    status = await probe(url, "HEAD");
    if (status === 405 || status === 501 || status >= 500) status = await probe(url, "GET");
  } catch {
    try {
      status = await probe(url, "GET");
    } catch (e) {
      return { ok: false, reason: `site unreachable (${String(e).slice(0, 60)})` };
    }
  }
  if (status === 404 || status === 410) return { ok: false, status, reason: `page not found (${status})` };
  if (status >= 500) return { ok: false, status, reason: `site error (${status})` };
  return { ok: true, status };
}
