// Opens pages politely: it says who it is, follows robots.txt, and waits between requests to the same site.
const AGENT = "StillPluggedBot";
const HEADERS = { "user-agent": `Mozilla/5.0 (compatible; ${AGENT}/1.0)`, "accept-language": "en" };
/** Time between two requests to the same site, in milliseconds. */
export const pace = { wait: 1000 };
const LARGEST = 5_000_000;

export type Page = { url: string; body: string };

/** Thrown when a page cannot be read. This never says anything about the startup. */
export class CouldNotCheck extends Error {}

const nextTurn = new Map<string, number>();
const robots = new Map<string, Promise<(path: string) => boolean>>();
export const sitemaps = new Map<string, string[]>();

async function get(url: URL): Promise<Response> {
  const turn = Math.max(Date.now(), nextTurn.get(url.host) ?? 0);
  nextTurn.set(url.host, turn + pace.wait);
  await new Promise((done) => setTimeout(done, turn - Date.now()));
  try {
    return await fetch(url, { headers: HEADERS, redirect: "manual", signal: AbortSignal.timeout(20_000) });
  } catch (error) {
    const code = (error as { cause?: { code?: unknown } }).cause?.code;
    throw new CouldNotCheck(`${url.href}: ${typeof code === "string" ? code : (error as Error).name}`);
  }
}

/** Reads robots.txt rules: the longest rule that matches a path wins, and "allow" wins a tie. */
export function robotsRules(text: string): (path: string) => boolean {
  const groups: { agents: string[]; rules: { allow: boolean; path: string }[] }[] = [];
  let open = false;
  for (const line of text.split(/\r?\n/)) {
    const [, key, value] = /^\s*([a-z-]+)\s*:\s*([^#]*)/i.exec(line) ?? [];
    if (!key) continue;
    if (/^user-agent$/i.test(key)) {
      if (!open) groups.push({ agents: [], rules: [] });
      open = true;
      groups.at(-1)!.agents.push(value.trim().toLowerCase());
    } else if (/^(dis)?allow$/i.test(key)) {
      open = false;
      if (value.trim()) groups.at(-1)?.rules.push({ allow: /^allow$/i.test(key), path: value.trim() });
    }
  }
  const mine = groups.filter((g) => g.agents.includes(AGENT.toLowerCase()));
  const rules = (mine.length > 0 ? mine : groups.filter((g) => g.agents.includes("*"))).flatMap((g) => g.rules);
  const matches = (rule: string, path: string) =>
    new RegExp(`^${rule.replace(/[.+?^{}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\$(?!$)/g, "\\$")}`).test(path);
  return (path) => {
    const best = rules
      .filter((r) => matches(r.path, path))
      .sort((a, b) => b.path.length - a.path.length || Number(b.allow) - Number(a.allow))[0];
    return best?.allow ?? true;
  };
}

function allowedOn(url: URL): Promise<(path: string) => boolean> {
  if (!robots.has(url.origin)) {
    robots.set(url.origin, (async () => {
      let target = new URL("/robots.txt", url);
      for (let hop = 0; hop < 5; hop++) {
        const response = await get(target);
        const to = response.headers.get("location");
        if (response.status >= 300 && response.status < 400 && to) {
          target = new URL(to, target);
          continue;
        }
        if (response.status >= 500) throw new CouldNotCheck(`${target.href}: answered ${response.status}`);
        // No robots.txt means there are no rules.
        const text = response.ok ? (await response.text()).slice(0, 500_000) : "";
        sitemaps.set(url.origin, [...text.matchAll(/^\s*sitemap\s*:\s*(\S+)/gim)].map((m) => m[1]));
        return robotsRules(text);
      }
      throw new CouldNotCheck(`${url.origin}/robots.txt: too many redirects`);
    })());
  }
  return robots.get(url.origin)!;
}

export async function fetchPage(address: string): Promise<Page> {
  let url = new URL(address);
  for (let hop = 0; hop < 6; hop++) {
    if (/(^|\.)linkedin\.com$/i.test(url.hostname)) throw new CouldNotCheck(`${url.href}: LinkedIn is never read`);
    if (!(await allowedOn(url))(url.pathname + url.search)) throw new CouldNotCheck(`${url.href}: robots.txt asks not to`);
    const response = await get(url);
    const to = response.headers.get("location");
    if (response.status >= 300 && response.status < 400 && to) {
      url = new URL(to, url);
      continue;
    }
    if (!response.ok) throw new CouldNotCheck(`${url.href}: answered ${response.status}`);
    if (Number(response.headers.get("content-length") ?? 0) > LARGEST) throw new CouldNotCheck(`${url.href}: too large`);
    try {
      return { url: url.href, body: await response.text() };
    } catch (error) {
      throw new CouldNotCheck(`${url.href}: ${(error as Error).name}`);
    }
  }
  throw new CouldNotCheck(`${address}: too many redirects`);
}
