// Reads what a page says: its date, its posts and who it names. Nothing here uses the network.
import { load, type Cheerio, type CheerioAPI } from "cheerio";
import { mentions } from "../src/lib/fact-rules.ts";

export type PageDate = { date: string; precision: "day" | "month" };
export type Post = { url: string; found: PageDate | null };

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?";

/** Reads the first date in a text. Dates like 03/04/2026 are skipped, because the day and month could be swapped. */
export function parseDate(text: string): PageDate | null {
  const year = "(20\\d\\d)(?!\\d)";
  const found: { at: number; y: string; m: number; d?: string }[] = [];
  const add = (pattern: string, read: (m: RegExpExecArray) => { y: string; m: number; d?: string }) => {
    const match = new RegExp(pattern, "i").exec(text);
    if (match) found.push({ at: match.index, ...read(match) });
  };
  const month = (name: string) => MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1;
  add(`(?<!\\d)${year.replace("(?!\\d)", "")}-(\\d\\d)-(\\d\\d)(?!\\d)`, (m) => ({ y: m[1], m: Number(m[2]), d: m[3] }));
  add(`\\b${MONTH}\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+${year}`, (m) => ({ y: m[3], m: month(m[1]), d: m[2] }));
  add(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+${MONTH},?\\s+${year}`, (m) => ({ y: m[3], m: month(m[2]), d: m[1] }));
  add(`\\b${MONTH},?\\s+${year}`, (m) => ({ y: m[2], m: month(m[1]) }));
  found.sort((a, b) => a.at - b.at || (a.d ? -1 : 1));
  const first = found[0];
  if (!first) return null;
  const date = `${first.y}-${String(first.m).padStart(2, "0")}-${(first.d ?? "1").padStart(2, "0")}`;
  const real = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(real.getTime()) || real.toISOString().slice(0, 10) !== date) return null;
  return { date, precision: first.d ? "day" : "month" };
}

type Node = { type: string; name?: string; data?: string; children?: Node[] };

/** Text of an element in reading order, with a space between blocks, so words from two blocks never join. */
function textOf($: CheerioAPI, within: string | Cheerio<never>): string {
  const parts: string[] = [];
  const walk = (node: Node) => {
    if (node.type === "text") parts.push(node.data ?? "");
    else if (!["script", "style", "noscript", "template"].includes(node.name ?? "")) node.children?.forEach(walk);
  };
  const [first] = $(within as string).first().toArray();
  if (first) walk(first as Node);
  return parts.join(" ").replace(/\s+/g, " ").trim();
}

/** The title of a post, without the site's name at the end. */
export function titleOf($: CheerioAPI, startup: string): string | null {
  const tidy = (text: string | undefined) => (text ?? "").replace(/\s+/g, " ").trim();
  const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  // A single main heading is the surest. Some sites give every page the same hidden title.
  const heading = $("h1").length === 1 ? tidy(textOf($, "h1")) : "";
  const full = heading || tidy($('meta[property="og:title"]').first().attr("content")) || tidy(textOf($, "h1")) || tidy($("title").first().text());
  // Everything from the site's own name onwards is dropped: "Kit | Blog | Acme" and "Kit - Acme - Tools for you".
  const parts = full.split(/(\s+[|–—·-]\s+)/);
  const own = parts.findIndex((part, i) => i > 0 && i % 2 === 0 && (plain(part) === plain(startup) || /^(blog|my framer site)$/i.test(part)));
  const title = (own > 0 ? parts.slice(0, own - 1) : parts).join("");
  return title && title.length <= 300 && plain(title) !== plain(startup) ? title : null;
}

/** Every object inside the page's structured data. */
function structuredData($: CheerioAPI): Record<string, unknown>[] {
  const all: Record<string, unknown>[] = [];
  const walk = (value: unknown) => {
    if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value === "object") {
      all.push(value as Record<string, unknown>);
      Object.values(value).forEach(walk);
    }
  };
  $('script[type="application/ld+json"]').each((_, el) => {
    try {
      walk(JSON.parse($(el).text()));
    } catch {
      // Broken structured data says nothing about the startup, so the rest of the page is still read.
    }
  });
  return all;
}

/** A short piece of text that is only a date, such as "By Ada, 17 December 2026". Dates inside sentences are not used. */
function shortDates($: CheerioAPI, within: string, skip: (el: never) => boolean = () => false): PageDate[] {
  const dates: PageDate[] = [];
  $(within).first().find("*").each((_, el) => {
    const element = $(el);
    if (element.children().length > 0 && element.children("svg, br, span").length !== element.children().length) return;
    if (element.parents("footer, script, style").length > 0 || element.is("footer, script, style")) return;
    const text = textOf($, element as never);
    if (text.length > 0 && text.length <= 45) {
      const date = parseDate(text);
      if (date && !skip(el as never)) dates.push(date);
    }
  });
  return dates;
}

/** Whether a date on a post's page sits in a box about another post, such as one under "Read next". */
function besideAnotherPost($: CheerioAPI, el: never, within: string, pageUrl: string): boolean {
  const page = new URL(pageUrl);
  const whole = $(within).first();
  for (let box: Cheerio<never> = $(el); box.length > 0 && !box.is(whole as never); box = box.parent() as never) {
    // The box that holds the page's main heading is about this post.
    if (box.find("h1").length > 0) return false;
    const links = box.find("a[href]").addBack("a[href]").toArray().map((a) => resolve($(a).attr("href")!, pageUrl));
    if (links.some((link) => link && isPost(link, page) && postKey(link.href) !== postKey(pageUrl))) return true;
  }
  return false;
}

/** How much text may stand between a post's main heading and its date. Later dates are part of the text or a table. */
const NEAR_HEADING = 500;

/** Whether a date stands far below the main heading, such as a day in a table. */
function farBelowHeading($: CheerioAPI, el: never, within: string): boolean {
  const heading = textOf($, `${within} h1`);
  const text = textOf($, within);
  const start = heading ? text.indexOf(heading) : -1;
  if (start < 0) return false;
  const date = textOf($, $(el) as never);
  const before = text.indexOf(date);
  return before > start && before - (start + heading.length) > NEAR_HEADING;
}

/**
 * The day a post says it was published. When its hidden data and its visible date differ, the older one is used,
 * because some sites reset one of them each time the page is built.
 */
export function publishedDate($: CheerioAPI, pageUrl: string): PageDate | null {
  const hidden = [
    ...structuredData($).map((item) => item.datePublished),
    $('meta[property="article:published_time"], meta[name="article:published_time"]').attr("content"),
    $('meta[name="date"], meta[name="publish_date"], meta[name="publish-date"], meta[itemprop="datePublished"]').attr("content"),
    $('[itemprop="datePublished"]').attr("datetime"),
  ];
  const main = $("article").length === 1 ? "article" : $("main").length > 0 ? "main" : "body";
  const stated = hidden.map((d) => (typeof d === "string" ? parseDate(d) : null)).find(Boolean) ?? null;
  const skip = (el: never) => besideAnotherPost($, el, main, pageUrl) || farBelowHeading($, el, main);
  const time = $(main).first().find("time[datetime]").toArray().find((el) => !skip(el as never));
  const visible = parseDate($(time).attr("datetime") ?? "") ?? shortDates($, main, skip)[0] ?? null;
  if (stated && visible) {
    // "December 2026" does not disagree with "17 December 2026".
    if (visible.precision === "month" && stated.date.startsWith(visible.date.slice(0, 7))) return stated;
    return visible.date < stated.date ? visible : stated;
  }
  return stated ?? visible;
}

// A listing may end with a language, such as /research/en.
const LISTING = /\/(blogs?|news|newsroom|articles?|posts?|resources|research|insights|changelog|updates|releases|release-notes|press|stories|journal|writing|case-studies|customer-stories)(\/[a-z]{2}(-[a-z]{2})?)?\/?$/i;
const NOT_A_POST = /\/(tags?|categor(y|ies)|authors?|page|feed|rss|search|topics?)(\/|$)|\.(xml|pdf|png|jpe?g|svg|webp|zip|mp4|css|js)$/i;
/** WordPress can put posts straight under their date, such as /2026/08/27/a. */
const UNDER_DATE = /^\/20\d\d\/\d\d\/(\d\d\/)?[^/]+\/?$/;
const POST_QUERY = ["post", "p", "slug", "article"];

const host = (url: URL) => url.hostname.replace(/^www\./, "").toLowerCase();

/** Whether a link stays on the startup's own site, including parts like blog.example.com. */
export function onSite(link: URL, site: URL): boolean {
  return /^https?:$/.test(link.protocol) && (host(link) === host(site) || host(link).endsWith(`.${host(site)}`));
}

export function linksOn($: CheerioAPI, pageUrl: string): URL[] {
  const base = $("base[href]").attr("href");
  const links: URL[] = [];
  $("a[href]").each((_, el) => {
    const link = resolve($(el).attr("href")!, base ? (resolve(base, pageUrl)?.href ?? pageUrl) : pageUrl);
    if (link) links.push(link);
  });
  return links;
}

function resolve(href: string, base: string): URL | null {
  try {
    const url = new URL(href, base);
    url.hash = "";
    return url;
  } catch {
    return null;
  }
}

/** Pages of the site that list posts, such as /blog. */
export function listingPages(links: URL[], site: URL): string[] {
  const own = links.filter((l) => onSite(l, site));
  const pages = own.filter((l) => LISTING.test(l.pathname) || (/^(blog|news|changelog)\./.test(host(l)) && l.pathname === "/"));
  return [...new Set(pages.map((l) => l.origin + l.pathname))];
}

export const isChangelog = (url: string) => /\/(changelog|updates|releases|release-notes)\/?$|\/\/changelog\./i.test(url);

export function isPost(link: URL, site: URL): boolean {
  if (!onSite(link, site) || NOT_A_POST.test(link.pathname)) return false;
  if (UNDER_DATE.test(link.pathname) && !/^\/20\d\d\/\d\d\/\d\d\/?$/.test(link.pathname)) return true;
  const parts = link.pathname.split("/").filter(Boolean);
  if (LISTING.test(link.pathname)) return POST_QUERY.some((key) => link.searchParams.has(key));
  return parts.length > 1 && parts.slice(0, -1).some((_, i) => LISTING.test(`/${parts[i]}`));
}

/** The day in an address such as /2026/08/27/a, where the site files each post under the day it was published. */
export function dateInAddress(url: string): PageDate | null {
  const found = /^\/(20\d\d)\/(\d\d)\/(\d\d)\/[^/]+\/?$/.exec(new URL(url).pathname);
  return found ? parseDate(`${found[1]}-${found[2]}-${found[3]}`) : null;
}

/** The same for every language or region of one post, such as /us/blog/a and /blog/a. */
export function postKey(url: string): string {
  const link = new URL(url);
  const path = link.pathname.replace(/^\/(?:[a-z]{2}(?:-[a-z]{2})?|intl|global)(?=\/)/i, "").replace(/\/$/, "");
  return host(link) + path + link.search;
}

/** The posts linked from a listing page, each with the date printed next to its link when there is one. */
export function postsOn($: CheerioAPI, pageUrl: string, site: URL): Post[] {
  const posts = new Map<string, Post>();
  const listing = new URL(pageUrl);
  const inListing = (l: URL) =>
    isPost(l, site) ||
    // A blog on its own address, such as blog.example.com, has posts straight under it.
    (listing.pathname === "/" && host(l) === host(listing) && host(listing) !== host(site) && l.pathname !== "/" && !NOT_A_POST.test(l.pathname));
  const target = (el: Parameters<typeof $>[0]) => {
    const link = resolve($(el as never).attr("href") ?? "", pageUrl);
    if (!link || !inListing(link)) return null;
    for (const key of [...link.searchParams.keys()]) if (!POST_QUERY.includes(key)) link.searchParams.delete(key);
    return link.href;
  };
  $("a[href]").each((_, el) => {
    const url = target(el as never);
    if (!url) return;
    let card = $(el);
    let found = parseDate(card.find("time[datetime]").attr("datetime") ?? "") ?? parseDate(textOf($, card as never));
    // Step out from the link while the box still holds only this post.
    while (!found && card.parent().length > 0 && !card.parent().is("body")) {
      card = card.parent();
      const others = card.find("a[href]").toArray().map((a) => target(a as never));
      if (others.some((other) => other && other !== url)) break;
      found = parseDate(card.find("time[datetime]").attr("datetime") ?? "") ?? parseDate(textOf($, card as never).slice(0, 600));
    }
    const known = posts.get(url);
    if (!known || (!known.found && found)) posts.set(url, { url, found });
  });
  return [...posts.values()];
}

/** The newest date printed on a changelog that keeps all its entries on one page. */
export function newestEntry($: CheerioAPI, today: string): PageDate | null {
  const main = $("main").length > 0 ? "main" : "body";
  const dates = shortDates($, main).filter((d) => d.date <= today);
  return dates.length < 2 ? null : dates.reduce((a, b) => (b.date > a.date ? b : a));
}

export function feedLinks($: CheerioAPI, pageUrl: string): string[] {
  return $('link[rel="alternate"][type="application/rss+xml"], link[rel="alternate"][type="application/atom+xml"]')
    .toArray()
    .flatMap((el) => resolve($(el).attr("href") ?? "", pageUrl)?.href ?? []);
}

export function postsInFeed(xml: string, feedUrl: string): Post[] {
  const $ = load(xml, { xml: true });
  return $("item, entry").toArray().flatMap((el) => {
    const item = $(el);
    const link = item.children("link").first();
    const url = resolve(item.children('link[rel="alternate"]').attr("href") ?? link.attr("href") ?? link.text().trim(), feedUrl);
    if (!url || url.href === feedUrl) return [];
    return [{ url: url.href, found: parseDate(item.children("pubDate, published, dc\\:date").first().text()) }];
  });
}

export function sitemapEntries(xml: string): { maps: string[]; pages: { url: string; changed: string }[] } {
  const $ = load(xml, { xml: true });
  const loc = (el: Parameters<typeof $>[0]) => $(el as never).children("loc").text().trim();
  return {
    maps: $("sitemap").toArray().map((el) => loc(el as never)),
    pages: $("url").toArray().map((el) => ({ url: loc(el as never), changed: $(el).children("lastmod").text().trim() })),
  };
}

const ROLE = "(?:co-?\\s?founders?|founders?|founding|ceo|cto|coo|chief\\s+\\w+\\s+officer)";
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");

/** How a page shows a founder in their role: as its author, or by name right next to a role. Null when it does not. */
export function founderOn($: CheerioAPI, founder: string): "wrote" | "named" | null {
  const authors = [
    ...structuredData($).flatMap((item) => [item.author].flat()).map((a) => (typeof a === "string" ? a : (a as { name?: unknown })?.name)),
    $('meta[name="author"]').attr("content"),
    $('[rel="author"], [itemprop="author"]').first().text(),
  ];
  if (authors.some((a) => typeof a === "string" && a.length <= 200 && mentions(a, founder))) return "wrote";
  const text = textOf($, $("article").length === 1 ? "article" : $("main").length > 0 ? "main" : "body");
  const name = escape(founder);
  if (new RegExp(`\\b(?:written\\s+)?by:?\\s+${name}(?!\\p{L})`, "iu").test(text.slice(0, 1500))) return "wrote";
  const near = new RegExp(`(?<!\\p{L})${name}(?!\\p{L}).{0,60}?\\b${ROLE}\\b|\\b${ROLE}\\b.{0,60}?(?<!\\p{L})${name}(?!\\p{L})`, "iu");
  return near.test(text) ? "named" : null;
}

export function namesStartup($: CheerioAPI, startup: string): boolean {
  const text = [$("title").text(), $('meta[property="og:site_name"]').attr("content") ?? "", textOf($, "body")].join(" ");
  return mentions(text, startup.replace(/,?\s+(inc|labs|ai)\.?$/i, "")) || mentions(text, startup);
}

export type YcPage = { status: string | null; founders: { name: string; bio: string; linkedin: string | null }[] };

/** The plain address of a LinkedIn profile. We only link to it and never open it. */
export function profileLink(address: unknown): string | null {
  const name = typeof address === "string" ? /^(?:https?:\/\/)?(?:[a-z]+\.)?linkedin\.com\/in\/([^/?#\s]+)/i.exec(address.trim())?.[1] : null;
  return name ? `https://www.linkedin.com/in/${name}` : null;
}

/** YC pages carry their company record as JSON. */
export function readYcPage($: CheerioAPI): YcPage | null {
  for (const el of $("[data-page]").toArray()) {
    try {
      const company = JSON.parse($(el).attr("data-page")!).props?.company;
      if (!company) continue;
      return {
        status: company.ycdc_status ?? null,
        founders: (company.founders ?? []).map((f: Record<string, unknown>) => ({
          name: String(f.full_name ?? ""),
          bio: String(f.founder_bio ?? ""),
          linkedin: profileLink(f.linkedin_url),
        })),
      };
    } catch {
      // Not the record we are looking for.
    }
  }
  return null;
}

/** Whether a founder's own profile says that they have left this startup. */
export function saysTheyLeft(bio: string, startup: string): boolean {
  const role = `${ROLE}(?:\\s*(?:&|and|\\/|,)\\s*${ROLE})*`;
  return new RegExp(`\\b(?:previously|formerly|former|ex)\\b[\\s,:-]*(?:an?\\s+|the\\s+)?${role}\\s*(?:,|of|at|@)?\\s*(?:of\\s+|at\\s+)?${escape(startup)}(?!\\p{L})`, "iu").test(bio);
}
