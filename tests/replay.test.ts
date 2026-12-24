import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { decideFacts, type Candidate, type FactType, type SourceKind } from "../src/lib/fact-rules";

type SavedFact = {
  startup: string; founder: string | null; type: FactType; date: string | null;
  source: string; checked: string; status: string;
};
const facts: SavedFact[] = JSON.parse(readFileSync("data/facts.json", "utf8"));

// What was noted about each page in the hand check. Pages not listed were ordinary: the link opened and the page
// named the startup (or was the company's own) and, for founder facts, the founder.
const news = ["jumpseataerospacenews", "aclanthology", "boye-co", "stanforddaily", "techcrunch", "accountingweb",
  "americanbazaaronline", "finance.yahoo", "financial-planning"];
const kindOf = (f: SavedFact): SourceKind => {
  if (f.source.includes("simplify.jobs") || f.source.includes("theorg.com")) return "directory";
  if (f.source.includes("ycombinator.com") || f.source.includes("aidenybai.com")) return "founder";
  return news.some((name) => f.source.includes(name)) ? "independent" : "company";
};
const toCandidate = (f: SavedFact): Candidate => ({
  type: f.type,
  founder: f.founder,
  sourceUrl: f.source,
  sourceKind: kindOf(f),
  linkOpens: true,
  pageDate: f.date?.padEnd(10, "-01") ?? null,
  checkedOn: f.checked,
  dateDoubt: f.startup === "cone" ? "The date may be set automatically" : undefined,
  namesStartup: true,
  namesFounder: f.founder !== null,
});

it("reaches the same decision as the hand check for every saved fact", () => {
  const different: string[] = [];
  for (const startup of new Set(facts.map((f) => f.startup))) {
    const own = facts.filter((f) => f.startup === startup);
    decideFacts(own.map(toCandidate), { founderLastSeen: {}, companyLastActive: null, changes: [] }).forEach((d, i) => {
      if (d.status !== own[i].status) different.push(`${startup} ${own[i].source}: ${d.status} (${d.reason})`);
    });
  }
  expect(different).toEqual([]);
  expect(facts).toHaveLength(47);
});
