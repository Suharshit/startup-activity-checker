import type { Fact } from "./data";

const RELEASE_PAGE = /^https:\/\/(www\.npmjs\.com\/package|apps\.apple\.com)\/|\/(changelog|releases?|release-notes)(\/|$)|\/\/changelog\./i;
const RELEASE_TITLE = /^(introducing|announcing|launching|meet|new:)\s|\b(is|are|now) (live|here|available|generally available)\b|\bnow in beta\b|\blaunch(es|ed)\b|\bv?\d+\.\d+(\.\d+)? (is|release)/i;
const NOT_PRODUCT = /\b(rais(e|es|ed|ing)|funding|seed|series [a-e]|round|hiring|joins?|partner(s|ship)?|award|event|webinar|ipo)\b/i;

/** Whether a page is about something the company released, judged by its address and title only. */
export function isRelease(page: { sourceUrl: string; title: string | null }): boolean {
  if (RELEASE_PAGE.test(page.sourceUrl)) return true;
  return page.title !== null && RELEASE_TITLE.test(page.title) && !NOT_PRODUCT.test(page.title);
}

/** The newest thing the company released. `facts` come newest first. */
export const lastShipped = (facts: Fact[]) =>
  facts.find((fact) => fact.type === "company_activity" && fact.date && isRelease(fact));

/** The newest pages from the last 12 months, each shown once. `facts` come newest first. */
export function recentActivity(facts: Fact[], since: string, most = 5): Fact[] {
  const pages = new Map<string, Fact>();
  for (const fact of facts) {
    if ((fact.type !== "company_activity" && fact.type !== "founder_seen") || !fact.date || fact.date < since) continue;
    const known = pages.get(fact.sourceUrl);
    // The same page can say something about the company and about a founder. The one with a title says more.
    if (!known || (!known.title && fact.title && fact.date === known.date)) pages.set(fact.sourceUrl, fact);
  }
  return [...pages.values()].slice(0, most);
}
