// The headline scoring rubric: five criteria, each scored 0-5, combined with fixed weights into a 0-100% score.
// The AI scores four criteria against written anchors; freshness is measured by code from the publish time.
// The total, the must-have minimums and the dealbreaker check are all computed here, so every score can be
// reproduced from its parts.

export type CriterionKey = "materiality" | "specificity" | "notPricedIn" | "freshness" | "tradability";

export interface Criterion {
  key: CriterionKey;
  label: string;
  weight: number; // percent of the total; the weights sum to 100
  question: string;
  anchors: [string, string, string]; // what 0, 3 and 5 look like
  mustHave?: number; // minimum score required to trade, regardless of the total
  scoredBy: "AI" | "code";
}

export const RUBRIC: Criterion[] = [
  {
    key: "materiality",
    label: "Materiality",
    weight: 35,
    question: "How big is this event for this company's value?",
    anchors: ["Routine or trivial (minor hire, conference talk)", "Meaningful but not company-changing (mid-size contract, modest buyback)", "Company-changing (definitive buyout, major approval, big guidance raise)"],
    mustHave: 3,
    scoredBy: "AI",
  },
  {
    key: "specificity",
    label: "Concrete fact",
    weight: 25,
    question: "Is there a hard, checkable fact in the news?",
anchors: ["Vague, promotional or rumoured (\"interest\", \"exploring\", \"potential\")", "Official announcement with specifics, but the outcome is not final yet", "Definitive and checkable: signed, approved or reported, with numbers and named parties"],
    mustHave: 3,
    scoredBy: "AI",
  },
  {
    key: "notPricedIn",
    label: "Room to move",
    weight: 20,
    question: "How much of the likely move is still left, given today's price change?",
    anchors: ["Already fully reflected in today's price", "Partly reflected", "Little or none reflected yet (clear gap to fair value)"],
    scoredBy: "AI",
  },
  {
    key: "freshness",
    label: "Freshness",
    weight: 10,
    question: "How new is the news?",
    anchors: ["More than 36 hours old", "8-16 hours old", "Under 3 hours old"],
    scoredBy: "code",
  },
  {
    key: "tradability",
    label: "Tradability",
    weight: 10,
    question: "Can the stock be bought and sold cleanly in 1-3 days?",
    anchors: ["Thin, very small or erratic stock", "Mid-size, normal trading", "Large, liquid, tight prices"],
    scoredBy: "AI",
  },
];

export type Scores = Record<CriterionKey, number>;

export interface RubricResult {
  scores: Scores;
  total: number; // 0-1
  dealbreaker?: string;
  failedMustHave?: string;
}

/** Freshness 0-5 from the age of the news in hours. */
export function freshnessScore(ageHours: number): number {
  if (!Number.isFinite(ageHours) || ageHours < 0) return 3;
  if (ageHours <= 3) return 5;
  if (ageHours <= 8) return 4;
  if (ageHours <= 16) return 3;
  if (ageHours <= 24) return 2;
  if (ageHours <= 36) return 1;
  return 0;
}

const clamp = (n: unknown) => {
  const v = Math.round(Number(n));
  return Number.isFinite(v) ? Math.min(5, Math.max(0, v)) : 0;
};

export function scoreRubric(ai: Partial<Record<CriterionKey, number>>, ageHours: number, dealbreaker?: string): RubricResult {
  const scores = {} as Scores;
  for (const c of RUBRIC) scores[c.key] = c.key === "freshness" ? freshnessScore(ageHours) : clamp(ai[c.key]);
  const total = RUBRIC.reduce((sum, c) => sum + (c.weight * scores[c.key]) / 5, 0) / 100;
  const failed = RUBRIC.find((c) => c.mustHave !== undefined && scores[c.key] < c.mustHave);
  return {
    scores,
    total,
    dealbreaker: dealbreaker?.trim() || undefined,
    failedMustHave: failed ? `${failed.label} ${scores[failed.key]}/5 is below the required ${failed.mustHave}/5` : undefined,
  };
}

/** One-line breakdown, e.g. "Materiality 5 · Concrete fact 5 · Room to move 4 · Freshness 3 · Tradability 3 = 87%". */
export function rubricLine(scores?: Partial<Scores>, total?: number): string {
  if (!scores) return "";
  const parts = RUBRIC.map((c) => `${c.label} ${scores[c.key] ?? "–"}`).join(" · ");
  return total === undefined ? parts : `${parts} = ${Math.round(total * 100)}%`;
}

/** The rubric as instructions for the AI. */
export function rubricPrompt(): string {
  return RUBRIC.filter((c) => c.scoredBy === "AI")
    .map((c) => `- ${c.key} (${c.label}, weight ${c.weight}%): ${c.question} 0 = ${c.anchors[0]}; 3 = ${c.anchors[1]}; 5 = ${c.anchors[2]}.`)
    .join("\n");
}
