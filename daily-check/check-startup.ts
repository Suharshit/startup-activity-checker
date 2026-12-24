// Looks at one startup's own site and its YC page, and lists the possible facts it finds.
import { load } from "cheerio";
import { isRelease } from "../src/lib/activity.ts";
import type { Candidate } from "../src/lib/fact-rules.ts";
import { CouldNotCheck, fetchPage, sitemaps } from "./fetch-page.ts";
import {
  feedLinks, founderOn, isChangelog, isPost, linksOn, listingPages, namesStartup, newestEntry, postKey, postsInFeed, postsOn,
  publishedDate, readYcPage, saysTheyLeft, sitemapEntries, titleOf, type PageDate, type Post,
} from "./read-page.ts";
import { isReleasePage, newestRelease } from "./releases.ts";

export type StartupToCheck = { slug: string; name: string; website: string | null; founders: string[]; /** npm and App Store pages that facts in use link to. */ releasePages: string[] };
export type Found = Candidate & { precision: PageDate["precision"] | null; summary: string; title: string | null };
export type Result = { found: Found[]; /** LinkedIn addresses that the YC page gives, by founder name. */ founderLinks: Map<string, string>; siteRead: boolean; postsRead: number; /** Posts that show no date we can read. */ undated: string[]; errors: string[]; /** Something failed that we did not plan for. */ broke: boolean };

const DATED_POSTS = 6;
const MOST_TO_OPEN = 12;
/** When none of the newest posts is about a release, this many older ones that look like it are opened too. */
const RELEASES_TO_OPEN = 3;
/** This many posts with the same day suggests that the site puts new dates on old posts. */
const SAME_DAY = 3;
/** Its other dates from around that day are doubted too, because such an update can take a few days. */
const DAYS_AROUND = 7;

/** `savedDates` holds the date each page had when it was saved before. */
export async function checkStartup(startup: StartupToCheck, today: string, savedDates: Map<string, string>): Promise<Result> {
  const result: Result = { found: [], founderLinks: new Map(), siteRead: false, postsRead: 0, undated: [], errors: [], broke: false };
  const attempt = async <T>(work: () => Promise<T>): Promise<T | null> => {
    try {
      return await work();
    } catch (error) {
      // A page that breaks the reader must not stop the check of every other startup.
      if (!(error instanceof CouldNotCheck)) result.broke = true;
      result.errors.push(error instanceof CouldNotCheck ? error.message : `unexpected problem: ${error}`);
      return null;
    }
  };
  const base = { checkedOn: today, linkOpens: true };

  await attempt(async () => {
    if (!startup.website) return;
    const home = await fetchPage(startup.website);
    result.siteRead = true;
    const { posts, changelogs } = await findPosts(home.url, home.body, attempt);

    for (const { url, date } of changelogs.filter((c) => c.date.date <= today)) {
      result.found.push({
        ...base, type: "company_activity", founder: null, sourceUrl: url, sourceKind: "company", namesStartup: true,
        namesFounder: false, pageDate: date.date, precision: date.precision, summary: "New entry in the company's changelog", title: null,
      });
    }

    const perDay = new Map<string, number>();
    for (const { found } of posts) if (found?.precision === "day") perDay.set(found.date, (perDay.get(found.date) ?? 0) + 1);

    const opened: { post: Post; date: PageDate | null; page: ReturnType<typeof load> }[] = [];
    const open = async (post: Post) => {
      const page = await attempt(() => fetchPage(post.url));
      if (!page) return;
      const $ = load(page.body);
      const own = publishedDate($);
      // The older of the two, for the same reason as inside publishedDate.
      const date = own && post.found ? (post.found.date < own.date && post.found.precision === "day" ? post.found : own) : (own ?? post.found);
      if (!post.found && date?.precision === "day") perDay.set(date.date, (perDay.get(date.date) ?? 0) + 1);
      opened.push({ post: { ...post, url: page.url }, date, page: $ });
    };
    const first = posts.slice(0, MOST_TO_OPEN);
    let next = 0;
    while (next < first.length && opened.filter((o) => o.date).length < DATED_POSTS) await open(first[next++]);
    if (!opened.some((o) => o.date && isRelease({ sourceUrl: o.post.url, title: titleOf(o.page, startup.name) }))) {
      const words = (post: Post) => (new URL(post.url).pathname.split("/").filter(Boolean).at(-1) ?? "").replace(/[-_]+/g, " ");
      const releases = posts.slice(next).filter((p) => isRelease({ sourceUrl: "", title: words(p) }));
      for (const post of releases.slice(0, RELEASES_TO_OPEN)) await open(post);
    }
    result.postsRead = opened.length;
    result.undated = opened.filter((o) => !o.date).map((o) => o.post.url);
    const updateDays = [...perDay].filter(([, count]) => count >= SAME_DAY).map(([day]) => Date.parse(day));
    const nearUpdate = (day: string) => updateDays.some((u) => Math.abs(u - Date.parse(day)) <= DAYS_AROUND * 86_400_000);

    for (const { post, date, page } of opened) {
      if (!date) continue;
      const before = savedDates.get(post.url);
      const dateDoubt =
        date.precision === "day" && nearUpdate(date.date)
          ? "The date may be set automatically: several posts share it or were dated within a week of it"
          : before && before < date.date
            ? "The date on this page has moved since it was first saved"
            : undefined;
      const shared = {
        ...base, sourceUrl: post.url, sourceKind: "company" as const, pageDate: date.date, precision: date.precision, dateDoubt,
        namesStartup: namesStartup(page, startup.name), title: titleOf(page, startup.name),
      };
      result.found.push({
        ...shared, type: "company_activity", founder: null, namesFounder: false, summary: "Post published on the company site",
      });
      for (const founder of startup.founders) {
        const how = founderOn(page, founder);
        if (!how) continue;
        result.found.push({
          ...shared, type: "founder_seen", founder, namesFounder: true,
          summary: how === "wrote" ? `Post by ${founder} on the company site` : `Post on the company site names ${founder} in their role`,
        });
      }
    }
  });

  for (const page of startup.releasePages.filter(isReleasePage)) {
    await attempt(async () => {
      const { date, summary, title } = await newestRelease(page);
      result.found.push({
        ...base, type: "company_activity", founder: null, sourceUrl: page, sourceKind: "company", namesStartup: true,
        namesFounder: false, pageDate: date, precision: "day", summary, title,
      });
    });
  }

  await attempt(async () => {
    const page = await fetchPage(`https://www.ycombinator.com/companies/${startup.slug}`);
    const yc = readYcPage(load(page.body));
    if (!yc) throw new CouldNotCheck(`${page.url}: the company record was not found on the page`);
    const change = { ...base, sourceUrl: page.url, pageDate: null, precision: null, title: null, namesStartup: true };
    for (const { name, bio, linkedin } of yc.founders) {
      const founder = startup.founders.find((f) => f === name.trim());
      if (founder && linkedin) result.founderLinks.set(founder, linkedin);
      if (founder && saysTheyLeft(bio, startup.name)) {
        result.found.push({
          ...change, type: "founder_moved", founder, sourceKind: "founder", namesFounder: true,
          summary: `${founder}'s YC profile describes them as a former founder of ${startup.name}`,
        });
      }
    }
    // One listing alone is not proof, so the rules hold these back until a second independent site agrees.
    if (yc.status === "Inactive" || yc.status === "Acquired") {
      result.found.push({
        ...change, type: yc.status === "Inactive" ? "shutdown" : "sale", founder: null, sourceKind: "independent", namesFounder: false,
        summary: `YC lists the company as ${yc.status.toLowerCase()}`,
      });
    }
  });

  return result;
}

/** Finds the site's posts, newest first where dates are known. */
async function findPosts(homeUrl: string, body: string, attempt: <T>(work: () => Promise<T>) => Promise<T | null>) {
  const site = new URL(homeUrl);
  const $home = load(body);
  const links = linksOn($home, homeUrl);
  const posts = new Map<string, Post & { changed: string; linked: boolean }>();
  const add = (post: Post, changed = "", linked = true) => {
    const id = postKey(post.url);
    const known = posts.get(id);
    posts.set(id, { url: known?.url ?? post.url, found: known?.found ?? post.found, changed: known?.changed || changed, linked: linked || known?.linked === true });
  };
  const changelogs: { url: string; date: PageDate }[] = [];
  const feeds = new Set(feedLinks($home, homeUrl));

  postsOn($home, homeUrl, site).forEach((p) => add(p));

  const named = sitemaps.get(site.origin) ?? [];
  const maps = named.length > 0 ? named : [new URL("/sitemap.xml", site).href];
  const pages: { url: string; changed: string }[] = [];
  // A missing sitemap is normal, so it is not reported.
  const quiet = async (address: string) => fetchPage(address).catch((error) => {
    if (error instanceof CouldNotCheck) return null;
    throw error;
  });
  for (const address of maps.slice(0, 2)) {
    const top = await quiet(address);
    if (!top) continue;
    const entries = sitemapEntries(top.body);
    pages.push(...entries.pages);
    const children = entries.maps.sort((a, b) => Number(/post|blog|news|article/i.test(b)) - Number(/post|blog|news|article/i.test(a)));
    for (const child of children.slice(0, 3)) {
      const map = await quiet(child);
      if (map) pages.push(...sitemapEntries(map.body).pages);
    }
  }
  const mapped = pages.flatMap((p) => (URL.canParse(p.url) ? [{ link: new URL(p.url), changed: p.changed }] : []));
  mapped.filter((p) => isPost(p.link, site)).forEach((p) => add({ url: p.link.href, found: null }, p.changed, false));

  const listings = listingPages([...links, ...mapped.map((p) => p.link)], site);
  for (const listing of listings.sort((a, b) => a.length - b.length).slice(0, 4)) {
    const page = await attempt(() => fetchPage(listing));
    if (!page) continue;
    const $ = load(page.body);
    feedLinks($, page.url).forEach((f) => feeds.add(f));
    const listed = postsOn($, page.url, site);
    listed.forEach((p) => add(p));
    const newest = isChangelog(listing) && listed.length === 0 ? newestEntry($, new Date().toISOString().slice(0, 10)) : null;
    if (newest) changelogs.push({ url: page.url, date: newest });
  }
  for (const feed of [...feeds].filter((f) => !/comments/i.test(f)).slice(0, 2)) {
    const page = await quiet(feed);
    if (page) postsInFeed(page.body, page.url).filter((p) => URL.canParse(p.url) && new URL(p.url).hostname.endsWith(site.hostname.replace(/^www\./, ""))).forEach((p) => add(p));
  }

  // Posts with a printed date come first. The sitemap's own date only helps to choose which posts to open.
  const order = (p: Post & { changed: string }) => p.found?.date ?? p.changed.slice(0, 10);
  const newest = [...posts.values()].sort((a, b) => order(b).localeCompare(order(a)));
  // Some sitemaps are full of undated help pages. When the first ones show no date, posts the site links to are next.
  const [first, rest] = [newest.slice(0, DATED_POSTS), newest.slice(DATED_POSTS)];
  return { posts: [...first, ...rest.filter((p) => p.linked), ...rest.filter((p) => !p.linked)], changelogs };
}
