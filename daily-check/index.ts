// The daily check. By default it only prints what it would save. Add --save to write to the database.
import { appendFileSync, readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { decideFacts, isImportant, type Decision } from "../src/lib/fact-rules.ts";
import { checkStartup, type Found, type Result } from "./check-startup.ts";
import { datesByPage, knownFrom, type SavedFact } from "./known.ts";

const save = process.argv.includes("--save");
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = save ? process.env.SUPABASE_SECRET_KEY : process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
if (!url || !key) throw new Error(`Add NEXT_PUBLIC_SUPABASE_URL and ${save ? "SUPABASE_SECRET_KEY" : "the publishable key"}.`);

const db = createClient(url, key, { auth: { persistSession: false } });
const today = new Date().toISOString().slice(0, 10);
const AT_ONCE = 5;

const { data: published } = await db
  .from("startups")
  .select("id, slug, name, website, founders (*), facts (*)")
  .eq("published", true)
  .order("name")
  .throwOnError();
if (published.length === 0) throw new Error("No startups to check.");
type Row = (typeof published)[number];
const startups = save ? published : [...published, ...waitingToBeAdded(published)];
type Checked = { row: Row; result: Result; decisions: Decision[] };

const run = save ? (await db.from("check_runs").insert({}).select("id").single().throwOnError()).data : null;
const checked: Checked[] = [];
try {
  const waiting = [...startups];
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (let row = waiting.shift(); row; row = waiting.shift()) checked.push(await check(row));
  }));
  if (save) await db.rpc("record_label_changes", { as_of: today }).throwOnError();
  await finish("succeeded");
} catch (error) {
  await finish("failed", error);
  throw error;
}

report();
// Most sites failing at once points to a problem on our side, so the job is marked as failed.
if (checked.filter((c) => c.result.siteRead).length < startups.length / 2) {
  console.error("Fewer than half of the sites could be read.");
  process.exitCode = 1;
}
if (checked.some((c) => c.result.broke)) {
  console.error("The reader hit a problem it was not built for. Look for \"unexpected problem\" above.");
  process.exitCode = 1;
}

/** A trial also reads the startups in data/startups.json that are not in the database yet. */
function waitingToBeAdded(rows: Row[]): Row[] {
  const known = new Set(rows.map((r) => r.slug));
  const all = JSON.parse(readFileSync(new URL("../data/startups.json", import.meta.url), "utf8")) as
    { slug: string; name: string; website: string; founders: { name: string }[] }[];
  return all.filter((s) => !known.has(s.slug)).map(({ slug, name, website, founders }) => ({
    id: slug, slug, name, website, founders: founders.map((f) => ({ id: f.name, name: f.name })), facts: [],
  }));
}

async function check(row: Row): Promise<Checked> {
  const names = new Map(row.founders.map((f) => [f.id, f.name as string]));
  const saved = row.facts.map((f) => ({ ...f, founder: names.get(f.founder_id) ?? null })) as SavedFact[];
  const known = knownFrom(saved);
  const releasePages = [...new Set(saved.filter((f) => f.status === "used").map((f) => f.source_url))];
  const result = await checkStartup({ ...row, founders: [...names.values()], releasePages }, today, datesByPage(saved));
  const decisions = decideFacts(result.found, known);

  if (save) {
    const ids = new Map(row.founders.map((f) => [f.name as string, f.id]));
    const rows = result.found
      .map((f, i) => ({ f, decision: decisions[i] }))
      .filter(({ f, decision }) => decision.status !== "left_out" || isNews(f, known))
      .map(({ f, decision }) => ({
        startup_id: row.id, founder_id: f.founder ? ids.get(f.founder) : null, type: f.type, summary: f.summary, title: f.title,
        source_url: f.sourceUrl, page_date: f.pageDate, date_precision: f.precision, checked_on: f.checkedOn, ...decision,
      }))
      // The table refuses future dates.
      .filter((r) => !r.page_date || r.page_date <= r.checked_on);
    if (rows.length > 0) {
      await db.from("facts")
        .upsert(rows, { onConflict: "startup_id,founder_id,type,source_url,page_date", ignoreDuplicates: true })
        .throwOnError();
    }
    // Facts saved before titles were kept get theirs now.
    for (const old of row.facts.filter((f) => !f.title)) {
      const title = result.found.find((f) => f.sourceUrl === old.source_url && f.pageDate === old.page_date && f.title)?.title;
      if (title) await db.from("facts").update({ title }).eq("id", old.id).throwOnError();
    }
    for (const founder of row.founders) {
      const link = result.founderLinks.get(founder.name);
      if (link && link !== founder.linkedin_url) await db.from("founders").update({ linkedin_url: link }).eq("id", founder.id).throwOnError();
    }
    // The page only says "last checked" for a day when the startup's own site could be read.
    if (result.siteRead) await db.from("startups").update({ last_checked_on: today }).eq("id", row.id).throwOnError();
  }
  return { row, result, decisions };
}

/** Facts left out are saved only when they would have mattered, so the table does not fill up with old posts. */
function isNews(f: Found, known: ReturnType<typeof knownFrom>): boolean {
  const last =
    f.type === "company_activity" ? known.companyLastActive
    : f.type === "founder_seen" ? Object.values(known.founderLastSeen).sort().at(-1)
    : null;
  return !f.pageDate || !last || f.pageDate > last;
}

async function finish(outcome: "succeeded" | "failed", error?: unknown) {
  if (!run) return;
  const errors = checked.flatMap((c) => c.result.errors.map((message) => ({ startup: c.row.slug, message })));
  if (error) errors.push({ startup: "", message: String(error) });
  await db.from("check_runs")
    .update({ finished_at: new Date().toISOString(), result: outcome, startups_checked: checked.filter((c) => c.result.siteRead).length, errors })
    .eq("id", run.id);
}

function report() {
  const lines = [`# Daily check, ${today}${save ? "" : " (trial, nothing saved)"}`, ""];
  for (const { row, result, decisions } of checked.sort((a, b) => a.row.name.localeCompare(b.row.name))) {
    lines.push(`## ${row.name}: ${result.siteRead ? `${result.postsRead} posts read` : "could not check the site"}`);
    result.found.forEach((f, i) => {
      const { status, reason } = decisions[i];
      // The log is public, so a claim that someone left or a company closed is not printed until it is proven.
      if (status !== "used" && isImportant(f.type) && reason !== "This change is already known") {
        lines.push("- leave out one unproven change (details are not printed)");
        return;
      }
      lines.push(`- ${{ used: "**USE**", older: "older", left_out: "leave out" }[status]} ${f.pageDate ?? "no date"} ${f.type}${f.founder ? ` (${f.founder})` : ""}: ${f.summary}. ${f.sourceUrl} [${reason}]${f.title ? ` "${f.title}"` : ""}`);
    });
    if (result.founderLinks.size > 0) lines.push(`- founder links: ${[...result.founderLinks].map(([name, link]) => `${name} ${link}`).join(", ")}`);
    result.undated.forEach((u) => lines.push(`- no date found on ${u}`));
    result.errors.forEach((e) => lines.push(`- could not check ${e}`));
    lines.push("");
  }
  console.log(lines.join("\n"));
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join("\n"));
}
