// Reads the date of the newest release from npm or the App Store. The packages and apps to read are the ones
// that a fact in use already links to, so each was matched to its startup before.
import { CouldNotCheck, fetchPage } from "./fetch-page.ts";

type Release = { date: string; summary: string; title: string | null };

const npmPackage = (page: string) => /^https:\/\/www\.npmjs\.com\/package\/((?:@[^/?#]+\/)?[^/?#]+)\/?$/.exec(page)?.[1];
const appId = (page: string) => /^https:\/\/apps\.apple\.com\/(?:[^?#]*\/)?id(\d+)\/?$/.exec(page)?.[1];

export const isReleasePage = (page: string) => Boolean(npmPackage(page) ?? appId(page));

export async function newestRelease(page: string): Promise<Release> {
  const name = npmPackage(page);
  if (name) {
    const address = `https://registry.npmjs.org/${name.replace("/", "%2f")}`;
    const { time } = await readJson<{ time?: Record<string, string> }>(address);
    // Test builds, such as 1.2.0-beta.1, are often published by a machine, so only finished versions count.
    const newest = Object.entries(time ?? {})
      .filter(([version]) => /^\d+\.\d+\.\d+$/.test(version))
      .reduce<[string, string] | null>((a, b) => (a && a[1] > b[1] ? a : b), null);
    return { date: day(newest?.[1], address), summary: `New version of ${name} released on npm`, title: `${name} ${newest?.[0]}` };
  }
  const address = `https://itunes.apple.com/lookup?id=${appId(page)}`;
  const { results } = await readJson<{ results?: { currentVersionReleaseDate?: string; trackName?: string; version?: string }[] }>(address);
  const app = results?.[0];
  return {
    date: day(app?.currentVersionReleaseDate, address), summary: "App updated on the App Store",
    title: app?.trackName && app.version ? `${app.trackName} ${app.version}` : null,
  };
}

async function readJson<T>(address: string): Promise<T> {
  const { body } = await fetchPage(address);
  try {
    return JSON.parse(body) as T;
  } catch {
    throw new CouldNotCheck(`${address}: the answer could not be read`);
  }
}

function day(date: string | undefined, address: string): string {
  const found = /^\d{4}-\d\d-\d\d(?=T)/.exec(date ?? "")?.[0];
  if (!found) throw new CouldNotCheck(`${address}: no release date found`);
  return found;
}
