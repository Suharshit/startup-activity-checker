import { afterAll, beforeEach, expect, it, vi } from "vitest";
import { checkStartup, type Found } from "../daily-check/check-startup";
import { pace } from "../daily-check/fetch-page";
import { decideFacts } from "../src/lib/fact-rules";

const today = "2026-12-24";
let pages: Record<string, string | number | { to: string }>;
let asked: string[];

// Each test uses its own site name, because robots.txt is remembered for the whole run.
beforeEach(() => {
  pace.wait = 0;
  asked = [];
  vi.stubGlobal("fetch", async (url: URL) => {
    asked.push(url.href);
    const page = pages[url.href] ?? 404;
    if (typeof page === "number") return new Response("", { status: page });
    if (typeof page === "object") return new Response("", { status: 301, headers: { location: page.to } });
    return new Response(page);
  });
});
afterAll(() => vi.unstubAllGlobals());

const post = (title: string, date: string, more = "") =>
  `<title>${title} | Acme</title><script type="application/ld+json">{"datePublished":"${date}"}</script><main><h1>${title}</h1>${more}</main>`;
const yc = (company: object) => `<div data-page='${JSON.stringify({ props: { company } })}'></div>`;
const active = yc({ ycdc_status: "Active", founders: [{ full_name: "Ada One", founder_bio: "Building Acme" }] });
const check = (website: string, saved = new Map<string, string>(), releasePages: string[] = []) =>
  checkStartup({ slug: "acme", name: "Acme", website, founders: ["Ada One", "Bo Two"], releasePages }, today, saved);
const short = (found: Found[]) => found.map((f) => [f.type, f.founder, f.pageDate, f.dateDoubt ? "doubt" : "ok"]);

it("follows the site to its blog and reads each post", async () => {
  pages = {
    "https://one.io/": { to: "https://www.one.ai/" },
    "https://www.one.ai/": `<a href="/blog">Blog</a><a href="/pricing">Pricing</a>`,
    "https://www.one.ai/blog": `<main><div><a href="/blog/new">New</a><i>17 Dec 2026</i></div><div><a href="/blog/old">Old</a><i>1 Nov 2026</i></div></main>`,
    "https://www.one.ai/blog/new": post("New", "2026-12-17"),
    "https://www.one.ai/blog/old": post("Old", "2026-11-01", "<p>By Ada One</p>"),
    "https://www.ycombinator.com/companies/acme": active,
  };
  const result = await check("https://one.io");
  expect(result).toMatchObject({ siteRead: true, postsRead: 2, errors: [], broke: false });
  expect(short(result.found)).toEqual([
    ["company_activity", null, "2026-12-17", "ok"], ["company_activity", null, "2026-11-01", "ok"], ["founder_seen", "Ada One", "2026-11-01", "ok"],
  ]);
  const decisions = decideFacts(result.found, { founderLastSeen: {}, companyLastActive: "2026-12-01", changes: [] });
  expect(decisions.map((d) => d.status)).toEqual(["used", "older", "used"]);
});

it("doubts dates that a site sets by itself", async () => {
  const names = ["a", "b", "c", "d"];
  pages = {
    "https://two.ai/": names.map((n) => `<a href="/blog/${n}">${n}</a>`).join(""),
    ...Object.fromEntries(names.map((n) => [`https://two.ai/blog/${n}`, post(n, "2026-12-23")])),
    "https://www.ycombinator.com/companies/acme": active,
  };
  expect(short((await check("https://two.ai/")).found)).toEqual(names.map(() => ["company_activity", null, "2026-12-23", "doubt"]));
});

it("doubts other dates from the week around a mass update, but not older ones", async () => {
  const dates = { a: "2026-12-23", b: "2026-12-23", c: "2026-12-23", d: "2026-12-19", e: "2026-11-02" };
  pages = {
    "https://redated.ai/": Object.keys(dates).map((n) => `<a href="/blog/${n}">${n}</a>`).join(""),
    ...Object.fromEntries(Object.entries(dates).map(([n, d]) => [`https://redated.ai/blog/${n}`, post(n, d)])),
    "https://www.ycombinator.com/companies/acme": active,
  };
  expect(short((await check("https://redated.ai/")).found).map((f) => f[3])).toEqual(["doubt", "doubt", "doubt", "doubt", "ok"]);
});

it("counts one post in several languages once", async () => {
  pages = {
    "https://regions.ai/": ["", "/us", "/intl"].map((r) => `<a href="${r}/blog/a">a</a>`).join(""),
    ...Object.fromEntries(["", "/us", "/intl"].map((r) => [`https://regions.ai${r}/blog/a`, post("a", "2026-12-20")])),
    "https://www.ycombinator.com/companies/acme": active,
  };
  expect(short((await check("https://regions.ai/")).found)).toEqual([["company_activity", null, "2026-12-20", "ok"]]);
});

it("keeps looking past posts without a date, and lists them", async () => {
  const names = ["a", "b", "c", "d", "e", "f", "g"];
  pages = {
    "https://undated.ai/": names.map((n) => `<a href="/post/${n}">${n}</a>`).join("") + `<a href="/research/en">Research</a>`,
    ...Object.fromEntries(names.map((n) => [`https://undated.ai/post/${n}`, n === "g" ? post(n, "2026-12-20") : `<main>${n}</main>`])),
    "https://www.ycombinator.com/companies/acme": active,
  };
  const result = await check("https://undated.ai/");
  expect(result.undated).toHaveLength(6);
  expect(short(result.found)).toEqual([["company_activity", null, "2026-12-20", "ok"]]);
});

it("reaches a linked post when the sitemap is full of undated pages", async () => {
  const help = Array.from({ length: 20 }, (_, i) => `https://help.ai/blog/info/${i}`);
  pages = {
    "https://help.ai/": `<a href="/blog/real">Real</a>`,
    "https://help.ai/sitemap.xml": `<urlset>${help.map((u) => `<url><loc>${u}</loc><lastmod>2026-12-24</lastmod></url>`).join("")}</urlset>`,
    ...Object.fromEntries(help.map((u) => [u, "<main>Help</main>"])),
    "https://help.ai/blog/real": post("Real", "2026-12-17"),
    "https://www.ycombinator.com/companies/acme": active,
  };
  expect(short((await check("https://help.ai/")).found)).toEqual([["company_activity", null, "2026-12-17", "ok"]]);
});

it("reads npm and App Store releases, without test builds, even when the site is down", async () => {
  const npm = "https://www.npmjs.com/package/@acme/kit", app = "https://apps.apple.com/us/app/acme/id42";
  pages = {
    "https://down.ai/": 503,
    "https://registry.npmjs.org/@acme%2fkit": JSON.stringify({
      time: { created: "2026-01-01T00:00:00Z", modified: "2026-12-24T00:00:00Z", "1.10.0": "2026-11-13T04:21:29Z", "1.9.0": "2026-10-01T00:00:00Z", "1.11.0-dev.1": "2026-12-23T00:00:00Z" },
    }),
    "https://itunes.apple.com/lookup?id=42": JSON.stringify({ results: [{ currentVersionReleaseDate: "2026-10-27T17:00:00Z" }] }),
    "https://www.ycombinator.com/companies/acme": active,
  };
  // A release page keeps its address, so its older saved date is no reason for doubt.
  const result = await check("https://down.ai/", new Map([[npm, "2026-10-01"]]), [npm, app, "https://news.com/acme"]);
  expect(result.siteRead).toBe(false);
  expect(result.found.map((f) => [f.sourceUrl, f.pageDate, f.dateDoubt])).toEqual([[npm, "2026-11-13", undefined], [app, "2026-10-27", undefined]]);
});

it("reports an app that is gone from the store, and finds nothing because of it", async () => {
  pages = {
    "https://gone.ai/": "Hi", "https://itunes.apple.com/lookup?id=43": `{"results":[]}`,
    "https://www.ycombinator.com/companies/acme": active,
  };
  const result = await check("https://gone.ai/", new Map(), ["https://apps.apple.com/app/id43"]);
  expect(result).toMatchObject({ found: [], broke: false });
  expect(result.errors).toHaveLength(1);
});

it("keeps titles, YC's founder links, and an older post about a release", async () => {
  const names = ["a", "b", "c", "d", "e", "f", "g", "introducing-kit"];
  pages = {
    "https://ship.ai/": names.map((n, i) => `<div><a href="/blog/${n}">x</a><i>2026-${String(12 - i).padStart(2, "0")}-01</i></div>`).join(""),
    ...Object.fromEntries(names.map((n, i) => [`https://ship.ai/blog/${n}`, post(n === "introducing-kit" ? "Introducing Kit" : `Post ${n}`, `2026-${String(12 - i).padStart(2, "0")}-01`)])),
    "https://www.ycombinator.com/companies/acme": yc({ ycdc_status: "Active", founders: [
      { full_name: "Ada One", founder_bio: "", linkedin_url: "https://linkedin.com/in/ada-one/?x=1" }, { full_name: "Bo Two", linkedin_url: "https://evil.com/in/bo" },
    ] }),
  };
  const result = await check("https://ship.ai/");
  expect(result.found.map((f) => f.title)).toEqual(["Post a", "Post b", "Post c", "Post d", "Post e", "Post f", "Introducing Kit"]);
  expect([...result.founderLinks]).toEqual([["Ada One", "https://www.linkedin.com/in/ada-one"]]);
  expect(asked.some((url) => url.includes("linkedin"))).toBe(false);
});

it("doubts a page whose date has moved since it was saved", async () => {
  pages = {
    "https://three.ai/": `<a href="/blog/a">a</a>`,
    "https://three.ai/blog/a": post("a", "2026-12-23"),
    "https://www.ycombinator.com/companies/acme": active,
  };
  expect(short((await check("https://three.ai/", new Map([["https://three.ai/blog/a", "2026-12-01"]]))).found)[0][3]).toBe("doubt");
});

it("reports a site that does not load, and finds nothing because of it", async () => {
  pages = { "https://four.ai/": 503, "https://www.ycombinator.com/companies/acme": active };
  const result = await check("https://four.ai/");
  expect(result).toMatchObject({ siteRead: false, found: [], broke: false });
  expect(result.errors).toHaveLength(1);
});

it("obeys robots.txt and never opens LinkedIn", async () => {
  pages = {
    "https://five.ai/robots.txt": "User-agent: *\nDisallow: /blog",
    "https://five.ai/": `<a href="/blog/a">a</a>`,
    "https://www.ycombinator.com/companies/acme": active,
  };
  await check("https://five.ai/");
  pages["https://six.ai/"] = { to: "https://www.linkedin.com/company/acme" };
  expect((await check("https://six.ai/")).siteRead).toBe(false);
  expect(asked.filter((u) => u.includes("/blog") || u.includes("linkedin"))).toEqual([]);
});

it("reports a founder who left, and does not trust YC's status alone", async () => {
  pages = {
    "https://seven.ai/": "Hi",
    "https://www.ycombinator.com/companies/acme": yc({ ycdc_status: "Inactive", founders: [{ full_name: "Bo Two", founder_bio: "Previously co-founder of Acme" }] }),
  };
  const { found } = await check("https://seven.ai/");
  expect(short(found)).toEqual([["founder_moved", "Bo Two", null, "ok"], ["shutdown", null, null, "ok"]]);
  expect(decideFacts(found, { founderLastSeen: {}, companyLastActive: null, changes: [] }).map((d) => d.status)).toEqual(["used", "left_out"]);
});
