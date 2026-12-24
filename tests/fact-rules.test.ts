import { describe, expect, it } from "vitest";
import { decideFacts, mentions, type Candidate, type Known } from "../src/lib/fact-rules";

const NOTHING: Known = { founderLastSeen: {}, companyLastActive: null, changes: [] };
const page = (over: Partial<Candidate> = {}): Candidate => ({
  type: "founder_seen",
  founder: "Ada One",
  sourceUrl: "https://news.example/a",
  sourceKind: "independent",
  linkOpens: true,
  pageDate: "2026-12-01",
  checkedOn: "2026-12-24",
  namesStartup: true,
  namesFounder: true,
  ...over,
});
const move = (over: Partial<Candidate> = {}) => page({ type: "founder_moved", ...over });
const post = (over: Partial<Candidate> = {}) =>
  page({ type: "company_activity", founder: null, namesFounder: false, sourceKind: "company", ...over });
const statuses = (candidates: Candidate[], known = NOTHING) => decideFacts(candidates, known).map((d) => d.status);

describe("is it dated, and about the right people?", () => {
  it("uses a dated page that names the founder and the startup", () => {
    expect(statuses([page()])).toEqual(["used"]);
  });

  it.each([
    ["the link does not open", { linkOpens: false }],
    ["there is no date", { pageDate: null }],
    ["the date is in the future", { pageDate: "2026-12-25" }],
    ["the date cannot be trusted", { dateDoubt: "The date may be set automatically" }],
    ["the startup is not named", { namesStartup: false }],
    ["the founder is not named in full", { namesFounder: false }],
    ["no founder was matched", { founder: null }],
    ["it is only a directory", { sourceKind: "directory" as const }],
  ])("leaves a page out when %s", (_, over) => {
    expect(statuses([page(over)])).toEqual(["left_out"]);
  });
});

describe("does it change the answer?", () => {
  it("keeps only the newest page, whatever order they were found in", () => {
    const older = page({ pageDate: "2026-03-01" });
    expect(statuses([older, page()])).toEqual(["left_out", "used"]);
    expect(statuses([page(), older])).toEqual(["used", "left_out"]);
  });

  it("leaves out a page that is no newer than what is known", () => {
    const known: Known = { founderLastSeen: { "Bo Two": "2026-12-01" }, companyLastActive: "2026-12-01", changes: [] };
    expect(statuses([page(), post()], known)).toEqual(["left_out", "left_out"]);
    expect(statuses([page({ pageDate: "2026-12-02" }), post({ pageDate: "2026-12-02" })], known)).toEqual(["used", "used"]);
  });

  it("uses an older sighting when it disproves a recorded move", () => {
    const known: Known = {
      founderLastSeen: { "Bo Two": "2026-12-10" },
      companyLastActive: null,
      changes: [{ type: "founder_moved", founder: "Ada One", date: "2026-11-01" }],
    };
    expect(statuses([page()], known)).toEqual(["used"]);
    expect(statuses([page({ pageDate: "2026-10-01" })], known)).toEqual(["left_out"]);
  });
});

describe("important changes need stronger proof", () => {
  it.each(["company", "founder", "new_employer"] as const)("accepts one page from the %s", (sourceKind) => {
    expect(statuses([move({ sourceKind })])).toEqual(["used"]);
  });

  it("needs two independent sites, not two pages on one site", () => {
    expect(statuses([move()])).toEqual(["left_out"]);
    expect(statuses([move(), move({ sourceUrl: "https://www.news.example/b" })])).toEqual(["left_out", "left_out"]);
    expect(statuses([move(), move({ sourceUrl: "https://other.example/b" })])).toEqual(["used", "used"]);
  });

  it("does not count a second source that never names the startup", () => {
    const weak = move({ sourceUrl: "https://other.example/b", namesStartup: false });
    expect(statuses([move(), weak])).toEqual(["left_out", "left_out"]);
  });

  it("counts the day it was checked when a live page has no date", () => {
    expect(statuses([move({ sourceKind: "founder", pageDate: null })])).toEqual(["used"]);
  });

  it("rejects a move when that founder was seen in their role later, even if the sighting is not shown", () => {
    const old = move({ sourceKind: "founder", pageDate: "2026-11-01" });
    const coFounder = page({ founder: "Bo Two", pageDate: "2026-12-20" });
    expect(statuses([old, page(), coFounder])).toEqual(["left_out", "left_out", "used"]);
    expect(statuses([old, coFounder])).toEqual(["used", "used"]);
  });

  it("does not repeat a change that is already known", () => {
    const known: Known = { ...NOTHING, changes: [{ type: "founder_moved", founder: "Ada One", date: "2026-11-01" }] };
    expect(statuses([move({ sourceKind: "founder" })], known)).toEqual(["left_out"]);
    expect(statuses([move({ sourceKind: "founder" }), move({ sourceKind: "company" })])).toEqual(["used", "left_out"]);
  });

  it("treats shutdowns, sales and new names the same way, without a founder", () => {
    for (const type of ["shutdown", "sale", "new_name"] as const) {
      const change = post({ type });
      expect(statuses([change])).toEqual(["used"]);
      expect(statuses([{ ...change, sourceKind: "independent" }])).toEqual(["left_out"]);
    }
  });
});

describe("finding a name in a page", () => {
  it("ignores case, accents and punctuation", () => {
    expect(mentions("Written by AURÉLIEN  Aubert, co-founder", "Aurelien Aubert")).toBe(true);
    expect(mentions("Efficient Computation Inc launched", "Efficient Computation Inc.")).toBe(true);
  });

  it("needs the full name as whole words", () => {
    expect(mentions("Posts by Aurelien", "Aurelien Aubert")).toBe(false);
    expect(mentions("Ten millionaires", "Million")).toBe(false);
    expect(mentions("anything", "")).toBe(false);
  });
});
