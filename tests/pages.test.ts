import { describe, expect, it } from "vitest";
import { cordMarkers } from "../src/lib/cord";
import type { Fact } from "../src/lib/data";
import { isRelease, recentActivity } from "../src/lib/activity";
import { currentNotices } from "../src/lib/notices";
import { searchByName } from "../src/lib/search";
import { formatDate, formatDayMonth, siteName } from "../src/lib/wording";

describe("search", () => {
  const items = ["Liquid Compute", "Efficient Computation Inc.", "Coupl", "goodfin"].map((name) => ({ name }));
  const names = (search: string) => searchByName(items, search).map((i) => i.name);

  it("ignores case, spaces and punctuation", () => {
    expect(names("LIQUIDcompute")).toEqual(["Liquid Compute"]);
    expect(names("Good Fin")).toEqual(["goodfin"]);
  });
  it("puts names that start with the search first", () => {
    expect(names("co")).toEqual(["Coupl", "Efficient Computation Inc.", "Liquid Compute"]);
  });
  it("finds nothing for an empty search", () => {
    expect(names("  .")).toEqual([]);
  });
});

describe("dates", () => {
  it("shows only what the source gave", () => {
    expect(formatDate("2026-12-01")).toBe("1 December 2026");
    expect(formatDate("2026-12-01", "month")).toBe("December 2026");
    expect(formatDate("2026-01-01", "year")).toBe("2026");
  });
  it("can leave out the year", () => {
    expect(formatDayMonth("2026-12-01")).toBe("1 December");
    expect(formatDayMonth("2026-12-01", "month")).toBe("December");
    expect(formatDayMonth("2026-01-01", "year")).toBe("2026");
  });
  it("shows a short site name", () => {
    expect(siteName("https://www.labric.co/blog")).toBe("labric.co");
  });
});

const fact = (over: Partial<Fact>): Fact => ({
  id: 1, type: "founder_moved", founderId: 1, founder: "Ada One", summary: "", title: null, sourceUrl: "https://example.com",
  date: "2026-11-01", precision: "day", checkedOn: "2026-12-24", ...over,
});

describe("the 12-month cord", () => {
  const today = "2026-12-24";
  const on = (date: string | null) => fact({ date });

  it("puts a year ago at the start and today at the end", () => {
    expect(cordMarkers(today, on("2025-12-24"), on(today)).map((m) => m.at)).toEqual([0, 100]);
  });
  it("leaves out dates it cannot show", () => {
    expect(cordMarkers(today, on("2025-12-23"), on(null))).toEqual([]);
    expect(cordMarkers(today)).toEqual([]);
  });
  it("lights a date from the last 60 days only", () => {
    expect(cordMarkers(today, on("2026-10-25"), on("2026-10-24")).map((m) => m.recent)).toEqual([true, false]);
  });
  it("never runs past today", () => {
    expect(cordMarkers(today, undefined, on("2026-12-25"))[0].at).toBe(100);
  });
});

describe("releases and recent activity", () => {
  it("knows a release by its address or title", () => {
    const release = (title: string | null, sourceUrl = "https://acme.com/blog/x") => isRelease({ title, sourceUrl });
    expect(["Introducing Kit", "Kit 2.0 is here", "Relay-1 is live", "Connect is generally available"].map((t) => release(t))).toEqual([true, true, true, true]);
    expect(["Announcing our $5M seed", "Introducing our partnership with Zed", "10 best tools for 2026", "What happens when a company goes public", null].map((t) => release(t)))
      .toEqual([false, false, false, false, false]);
    expect(release(null, "https://www.npmjs.com/package/kit")).toBe(true);
    expect(release("Notes", "https://acme.com/changelog")).toBe(true);
    expect(release("Pipelines land data", "https://acme.com/blog/kit-generally-available/")).toBe(true);
  });
  it("shows each page once, newest first, from the last 12 months", () => {
    const post = (id: number, over: Partial<Fact>) => fact({ id, type: "company_activity", sourceUrl: `https://acme.com/${id}`, ...over });
    const list = recentActivity([
      post(1, { type: "founder_seen", sourceUrl: "https://acme.com/a" }), post(2, { sourceUrl: "https://acme.com/a", title: "A" }),
      post(3, { type: "founder_moved" }), post(4, { date: "2026-02-01" }), post(5, { date: "2025-12-01" }), post(6, { date: null }),
    ], "2025-12-24");
    expect(list.map((f) => f.id)).toEqual([2, 4]);
  });
});

describe("notices", () => {
  const seen = (over: Partial<Fact>) => fact({ id: 2, type: "founder_seen", ...over });

  it("drops a move once that founder is seen in their role again", () => {
    expect(currentNotices([fact({}), seen({ date: "2026-10-01" })])).toHaveLength(1);
    expect(currentNotices([fact({}), seen({ date: "2026-12-01", founderId: 2 })])).toHaveLength(1);
    expect(currentNotices([fact({}), seen({ date: "2026-12-01" })])).toHaveLength(0);
  });
  it("uses the day it was checked when the page has no date", () => {
    expect(currentNotices([fact({ date: null, precision: null }), seen({ date: "2026-12-01" })])).toHaveLength(1);
  });
  it("keeps shutdowns and leaves out ordinary facts", () => {
    expect(currentNotices([fact({ type: "shutdown" }), seen({}), fact({ type: "company_activity" })])).toHaveLength(1);
  });
});
