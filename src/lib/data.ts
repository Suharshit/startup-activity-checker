import "server-only";
import { createClient } from "@supabase/supabase-js";
import { cacheLife } from "next/cache";
import type { FactType } from "./fact-rules";
import type { DatePrecision, Label } from "./wording";

export type StartupSummary = { slug: string; name: string; batch: string | null; label: Label };

export type Fact = {
  id: number;
  type: FactType;
  founderId: number | null;
  founder: string | null;
  summary: string;
  title: string | null;
  sourceUrl: string;
  date: string | null;
  precision: DatePrecision | null;
  checkedOn: string;
};

export type Startup = StartupSummary & {
  website: string | null;
  founders: { name: string; linkedin: string | null }[];
  lastCheckedOn: string | null;
  /** The day this page was built, so the 12-month line and the label use the same day. */
  today: string;
  facts: Fact[];
};

// The publishable key can only read what the database lets every visitor read.
function database() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("Add the Supabase URL and publishable key to .env.local (see .env.example).");
  return createClient(url, key, { auth: { persistSession: false } });
}

export async function getStartups(): Promise<StartupSummary[]> {
  "use cache";
  cacheLife("hours");
  const db = database();
  const [startups, statuses] = await Promise.all([
    db.from("startups").select("id, slug, name, yc_batch").order("name").throwOnError(),
    db.from("startup_status").select("startup_id, label").throwOnError(),
  ]);
  const labels = new Map(statuses.data.map((s) => [s.startup_id, s.label as Label]));
  return startups.data.map((s) => ({
    slug: s.slug,
    name: s.name,
    batch: s.yc_batch,
    label: labels.get(s.id) ?? "no_recent_activity",
  }));
}

export async function getStartup(slug: string): Promise<Startup | null> {
  "use cache";
  cacheLife("hours");
  const db = database();
  const { data: s } = await db
    .from("startups")
    .select(
      `id, slug, name, website, yc_batch, last_checked_on, founders (id, name, linkedin_url),
       facts (id, type, founder_id, summary, title, source_url, page_date, date_precision, checked_on)`,
    )
    .eq("slug", slug)
    .maybeSingle()
    .throwOnError();
  if (!s) return null;
  const { data: status } = await db
    .from("startup_status")
    .select("label")
    .eq("startup_id", s.id)
    .single()
    .throwOnError();

  const founderNames = new Map(s.founders.map((f) => [f.id, f.name as string]));
  const facts = s.facts.map((f) => ({
    id: f.id,
    type: f.type as FactType,
    founderId: f.founder_id,
    founder: founderNames.get(f.founder_id) ?? null,
    summary: f.summary,
    title: f.title,
    sourceUrl: f.source_url,
    date: f.page_date,
    precision: f.date_precision as DatePrecision | null,
    checkedOn: f.checked_on,
  }));
  facts.sort((a, b) => (b.date ?? b.checkedOn).localeCompare(a.date ?? a.checkedOn));

  return {
    slug: s.slug,
    name: s.name,
    batch: s.yc_batch,
    website: s.website,
    label: status.label as Label,
    founders: s.founders.map((f) => ({ name: f.name, linkedin: f.linkedin_url })),
    lastCheckedOn: s.last_checked_on,
    today: new Date().toISOString().slice(0, 10),
    facts,
  };
}
