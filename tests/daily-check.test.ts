import { load } from "cheerio";
import { describe, expect, it } from "vitest";
import { robotsRules } from "../daily-check/fetch-page";
import { datesByPage, knownFrom, type SavedFact } from "../daily-check/known";
import {
  dateInAddress, founderOn, isPost, listingPages, newestEntry, onSite, parseDate, postsInFeed, postsOn, publishedDate, saysTheyLeft, sitemapEntries, titleOf,
} from "../daily-check/read-page";

const site = new URL("https://www.acme.com/");
const dateOf = (html: string) => publishedDate(load(html), "https://www.acme.com/blog/a")?.date ?? null;

describe("reading dates", () => {
  it("ignores the date of another post shown on the page", () => {
    const next = '<section><h2>Read next</h2><a href="/blog/b"><h3>B</h3><p>16 September 2026</p></a></section>';
    const card = '<div><time datetime="2026-09-16">16 Sep</time><h3><a href="/blog/b">B</a></h3></div>';
    expect(dateOf(`<main><h1>A</h1><p>Text</p>${next}${card}</main>`)).toBeNull();
    expect(dateOf(`<main><header><h1>A</h1><p>30 October 2026</p></header>${next}</main>`)).toBe("2026-10-30");
    expect(dateOf(`<main><a href="/blog/a">Share</a><p>30 October 2026</p>${next}</main>`)).toBe("2026-10-30");
  });
  it("ignores a day far down in the text", () => {
    const page = (top: string) => `<main><h1>A</h1>${top}<p>${"Some words. ".repeat(60)}</p><table><tr><td>29 September 2026</td></tr></table></main>`;
    expect(dateOf(page(""))).toBeNull();
    expect(dateOf(page("<p>30 October 2026</p>"))).toBe("2026-10-30");
  });
  it("reads the ways sites write a date", () => {
    for (const text of ["2026-12-17T23:30:00-08:00", "December 17, 2026", "Dec 17 2026", "17th December 2026", "Thu, 17 Dec 2026 10:00:00 GMT"]) {
      expect(parseDate(text)).toEqual({ date: "2026-12-17", precision: "day" });
    }
    expect(parseDate("Sept. 2026")).toEqual({ date: "2026-09-01", precision: "month" });
  });
  it("skips dates that are unclear or impossible", () => {
    for (const text of ["03/04/2026", "2026", "31 February 2026", "Marching in 2026", "May the best win"]) expect(parseDate(text)).toBeNull();
  });
});

describe("the date of a post", () => {
  const hidden = (date: string) => `<script type="application/ld+json">{"@graph":[{"@type":"BlogPosting","datePublished":"${date}"}]}</script>`;
  it("uses hidden data or a date shown on its own", () => {
    expect(dateOf(hidden("2026-12-01"))).toBe("2026-12-01");
    expect(dateOf(`<main><h1>Hi</h1><span>Ada One · 5 Nov 2026</span></main>`)).toBe("2026-11-05");
  });
  it("uses the older date when the two differ", () => {
    expect(dateOf(`${hidden("2026-12-24")}<main><p>5 November 2026</p></main>`)).toBe("2026-11-05");
    expect(dateOf(`${hidden("2026-11-05")}<main><p>November 2026</p></main>`)).toBe("2026-11-05");
  });
  it("ignores dates in sentences, footers and broken data", () => {
    expect(dateOf(`<script type="application/ld+json">{oops</script><main><p>We started the company in a small flat back in December 2020.</p></main><footer><p>1 May 2026</p></footer>`)).toBeNull();
  });
});

describe("finding posts", () => {
  it("knows a post from a listing, a tag page or another site", () => {
    const yes = ["/blog/a", "/en/news/2026/a", "/us/blog?post=a", "/2026/08/27/a/"];
    const no = ["/blog", "/blog/tag/a", "/about/team", "https://other.com/blog/a", "/2026/08/27/"];
    expect(yes.map((p) => isPost(new URL(p, site), site))).toEqual([true, true, true, true]);
    expect(no.map((p) => isPost(new URL(p, site), site))).toEqual([false, false, false, false, false]);
    expect(onSite(new URL("https://notacme.com"), site)).toBe(false);
    expect(listingPages([new URL("https://blog.acme.com/"), new URL("/blog?x=1", site), new URL("/pricing", site)], site))
      .toEqual(["https://blog.acme.com/", "https://www.acme.com/blog"]);
  });
  it("pairs each post with the date in its own box only", () => {
    const $ = load(`<main><div><div><a href="/blog/a">A</a><p>5 Nov 2026</p></div><div><a href="/blog/b">B</a></div></div></main>`);
    expect(postsOn($, "https://www.acme.com/blog", site)).toEqual([
      { url: "https://www.acme.com/blog/a", found: { date: "2026-11-05", precision: "day" } },
      { url: "https://www.acme.com/blog/b", found: null },
    ]);
  });
  it("does not take the pages of a second site for posts", () => {
    const $ = load(`<main><a href="/news/">News</a><a href="/our-company/">Us</a><a href="/2026/08/27/a/">A</a></main>`);
    expect(postsOn($, "https://wp2.acme.com/news/", site).map((p) => p.url)).toEqual(["https://wp2.acme.com/2026/08/27/a/"]);
    expect(postsOn($, "https://blog.acme.com/", site).map((p) => p.url)).toContain("https://blog.acme.com/our-company/");
  });
  it("reads the day a post is filed under", () => {
    expect(dateInAddress("https://acme.com/2026/08/27/a/")).toEqual({ date: "2026-08-27", precision: "day" });
    expect(dateInAddress("https://acme.com/blog/2026-ideas")).toBeNull();
    expect(dateInAddress("https://acme.com/2026/99/99/a")).toBeNull();
  });
  it("reads feeds, sitemaps and one-page changelogs", () => {
    const rss = `<rss><channel><item><link>https://www.acme.com/blog/a</link><pubDate>Thu, 17 Dec 2026 10:00:00 GMT</pubDate></item></channel></rss>`;
    const atom = `<feed><entry><link href="/blog/b"/><published>2026-12-01T00:00:00Z</published></entry></feed>`;
    expect(postsInFeed(rss, "https://www.acme.com/rss")[0].found?.date).toBe("2026-12-17");
    expect(postsInFeed(atom, "https://www.acme.com/atom")[0].url).toBe("https://www.acme.com/blog/b");
    expect(sitemapEntries(`<sitemapindex><sitemap><loc>https://a.com/x.xml</loc></sitemap></sitemapindex>`).maps).toEqual(["https://a.com/x.xml"]);
    expect(newestEntry(load(`<main><h2>1 Jan 2027</h2><h2>2 Dec 2026</h2><h2>1 Dec 2026</h2></main>`), "2026-12-24")?.date).toBe("2026-12-02");
  });
});

describe("who a page names", () => {
  const on = (html: string) => founderOn(load(html), "Ada One");
  it("accepts an author, or a name next to a role", () => {
    expect(on(`<meta name="author" content="Ada One"><main>Hi</main>`)).toBe("wrote");
    expect(on(`<main><p>By Ada One</p></main>`)).toBe("wrote");
    expect(on(`<main><b>Ada One</b><i>Co-founder &amp; CEO</i></main>`)).toBe("named");
  });
  it("does not accept a name alone, part of a name, or hidden scripts", () => {
    expect(on(`<main><p>Thanks to Ada One for the photo.</p></main>`)).toBeNull();
    expect(on(`<main><p>CEO Ada Onerous spoke.</p></main>`)).toBeNull();
    expect(on(`<main><p>Hi</p><script>"Ada One, CEO"</script></main>`)).toBeNull();
  });
  it("sees when a founder's own profile says they left", () => {
    expect(saysTheyLeft("Running Bernie. Previously co-founder of Acme.", "Acme")).toBe(true);
    expect(saysTheyLeft("Former Co-Founder & CTO at Acme", "Acme")).toBe(true);
    expect(saysTheyLeft("Co-founder of Acme. Previously engineer at Stripe.", "Acme")).toBe(false);
    expect(saysTheyLeft("Previously founder of Zed. Now building Acme.", "Acme")).toBe(false);
    expect(saysTheyLeft("Previously co-founder of Acmeville", "Acme")).toBe(false);
  });
});

describe("titles", () => {
  it("drops the site's name but keeps the rest", () => {
    const title = (text: string) => titleOf(load(`<title>${text}</title>`), "Acme");
    expect(title("Kit – a new tool | Acme")).toBe("Kit – a new tool");
    expect(title("Kit | Blog | Acme AI")).toBe("Kit");
    expect(title("Kit - Acme - Tools for you")).toBe("Kit");
    expect(title("Acme")).toBeNull();
    expect(titleOf(load(`<meta property="og:title" content="Acme: tools"><h1>Real <b>title</b></h1>`), "Acme")).toBe("Real title");
    expect(titleOf(load(`<h1><span>FBT:</span> a checked <i>first</i> draft</h1>`), "Acme")).toBe("FBT: a checked first draft");
  });
});

describe("robots.txt", () => {
  it("follows the group for this check, then the longest rule", () => {
    const all = robotsRules("User-agent: *\nDisallow: /private\nAllow: /private/blog\nDisallow: /*.json$");
    expect(["/", "/private/x", "/private/blog/a", "/a.json", "/a.json?x"].map(all)).toEqual([true, false, true, false, true]);
    const mine = robotsRules("User-agent: *\nDisallow:\n\nUser-agent: Other\nUser-agent: StillPluggedBot\nDisallow: /");
    expect(mine("/blog")).toBe(false);
    expect(robotsRules("")("/blog")).toBe(true);
  });
});

describe("what is already known", () => {
  const fact = (over: Partial<SavedFact>): SavedFact => ({
    type: "company_activity", founder: null, source_url: "https://acme.com/blog/a", page_date: "2026-11-01", checked_on: "2026-12-24", status: "used", ...over,
  });
  it("uses the newest fact in use, and the day checked for undated changes", () => {
    const known = knownFrom([
      fact({}), fact({ page_date: "2026-12-01" }), fact({ page_date: "2026-12-20", status: "left_out" }),
      fact({ type: "founder_seen", founder: "Ada One", page_date: "2026-10-01" }), fact({ type: "founder_moved", founder: "Bo Two", page_date: null }),
    ]);
    expect(known).toEqual({
      companyLastActive: "2026-12-01", founderLastSeen: { "Ada One": "2026-10-01" },
      changes: [{ type: "founder_moved", founder: "Bo Two", date: "2026-12-24" }],
    });
  });
  it("remembers the oldest date a page was saved with, even when it was left out", () => {
    expect(datesByPage([fact({}), fact({ page_date: "2026-10-01", status: "left_out" })]).get("https://acme.com/blog/a")).toBe("2026-10-01");
  });
});
