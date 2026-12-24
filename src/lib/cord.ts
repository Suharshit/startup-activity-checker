import type { Fact } from "./data";

export type Marker = { who: "Founder" | "Company"; fact: Fact; at: number; recent: boolean };

const DAY = 86_400_000;
const time = (date: string) => Date.parse(`${date}T00:00:00Z`);

/**
 * Where the last seen dates sit on a line covering the 12 months up to today, from 0 to 100.
 * Dates older than that are left out, because the line does not reach them.
 */
export function cordMarkers(today: string, founderSeen?: Fact, companyActive?: Fact): Marker[] {
  const end = time(today);
  const start = time(yearBefore(today));
  const marker = (who: Marker["who"], fact?: Fact): Marker[] => {
    if (!fact?.date) return [];
    const at = time(fact.date);
    if (at < start) return [];
    return [{ who, fact, at: Math.min(100, ((at - start) / (end - start)) * 100), recent: end - at <= 60 * DAY }];
  };
  return [...marker("Founder", founderSeen), ...marker("Company", companyActive)];
}

export function yearBefore(today: string): string {
  const date = new Date(time(today));
  date.setUTCFullYear(date.getUTCFullYear() - 1);
  return date.toISOString().slice(0, 10);
}
