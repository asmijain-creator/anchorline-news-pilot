// Gemini REST client with JSON output, retries, model fallback and cost tracking.
import { env } from "./config";
import { db } from "./db";
import { nyDate } from "./time";

const BASE = "https://generativelanguage.googleapis.com/v1beta";
let resolvedModel: string | null = null;

async function pickFallbackModel(): Promise<string> {
  const res = await fetch(`${BASE}/models?pageSize=200`, { headers: { "x-goog-api-key": env.geminiKey } });
  if (!res.ok) throw new Error(`Gemini model list failed: ${res.status}`);
  const j = (await res.json()) as { models: { name: string; supportedGenerationMethods?: string[] }[] };
  const usable = j.models
    .filter((m) => m.supportedGenerationMethods?.includes("generateContent"))
    .map((m) => m.name.replace(/^models\//, ""))
    .filter((n) => /flash/.test(n) && !/(image|tts|audio|live|lite|exp|preview)/.test(n));
  usable.sort().reverse();
  if (!usable.length) throw new Error("No usable Gemini flash model found");
  return usable[0];
}

async function recordCost(inputTokens: number, outputTokens: number) {
  const date = nyDate();
  const costs = await db.costs();
  const day = costs[date] ?? { date, calls: 0, inputTokens: 0, outputTokens: 0, usd: 0 };
  day.calls += 1;
  day.inputTokens += inputTokens;
  day.outputTokens += outputTokens;
  day.usd += (inputTokens * env.geminiInputPrice + outputTokens * env.geminiOutputPrice) / 1e6;
  costs[date] = day;
  await db.setCosts(costs);
}

export async function geminiJSON<T>(system: string, prompt: string): Promise<T> {
  if (!env.geminiKey) throw new Error("GEMINI_API_KEY is not set");
  let model = resolvedModel ?? env.geminiModel;
  let lastErr: unknown;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const res = await fetch(`${BASE}/models/${model}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": env.geminiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: "application/json", temperature: 0.2 },
        }),
      });
      if ((res.status === 404 || res.status === 400) && attempt <= 1) {
        const body = await res.text();
        if (res.status === 404 || /Interactions API|no longer available|not supported|not found/i.test(body)) {
          model = model !== "gemini-flash-latest" ? "gemini-flash-latest" : await pickFallbackModel();
          resolvedModel = model;
          continue;
        }
        throw new Error(`Gemini ${res.status}: ${body.slice(0, 300)}`);
      }
      if (res.status === 429 || res.status >= 500) {
        lastErr = new Error(`Gemini ${res.status}: ${(await res.text()).slice(0, 200)}`);
        await new Promise((r) => setTimeout(r, 2000 * (attempt + 1) ** 2));
        continue;
      }
      if (!res.ok) throw new Error(`Gemini ${res.status}: ${(await res.text()).slice(0, 300)}`);
      const j = await res.json();
      resolvedModel = model;
      const u = j.usageMetadata ?? {};
      await recordCost(u.promptTokenCount ?? 0, (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0));
      const text: string = (j.candidates?.[0]?.content?.parts ?? [])
        .map((p: { text?: string }) => p.text ?? "")
        .join("");
      const cleaned = text.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim();
      return JSON.parse(cleaned) as T;
    } catch (e) {
      lastErr = e;
      if (e instanceof SyntaxError) continue; // malformed JSON: retry once more
      if (attempt >= 1) break;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

export function currentModel() {
  return resolvedModel ?? env.geminiModel;
}
