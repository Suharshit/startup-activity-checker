import type { FactType, Known } from "../src/lib/fact-rules.ts";

export type SavedFact = {
  type: FactType; founder: string | null; source_url: string; page_date: string | null; checked_on: string; status: string;
};

/** What the facts in use already say about a startup, in the form the rules need. */
export function knownFrom(facts: SavedFact[]): Known {
  const known: Known = { founderLastSeen: {}, companyLastActive: null, changes: [] };
  for (const f of facts.filter((fact) => fact.status === "used")) {
    const date = f.page_date ?? f.checked_on;
    if (f.type === "founder_seen" && f.founder) {
      if (date > (known.founderLastSeen[f.founder] ?? "")) known.founderLastSeen[f.founder] = date;
    } else if (f.type === "company_activity") {
      if (date > (known.companyLastActive ?? "")) known.companyLastActive = date;
    } else {
      known.changes.push({ type: f.type, founder: f.founder, date });
    }
  }
  return known;
}

/** The oldest date each page was saved with. */
export function datesByPage(facts: SavedFact[]): Map<string, string> {
  const dates = new Map<string, string>();
  for (const f of facts) {
    if (f.page_date && f.page_date < (dates.get(f.source_url) ?? "9999")) dates.set(f.source_url, f.page_date);
  }
  return dates;
}
