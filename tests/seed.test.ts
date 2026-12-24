import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";

it("gives the startups the labels that follow from the facts found by hand", async () => {
  const db = new PGlite();
  await db.exec("create role anon; create role authenticated; create role service_role;");
  for (const file of readdirSync("supabase/migrations").sort()) {
    await db.exec(readFileSync(`supabase/migrations/${file}`, "utf8"));
  }
  const seed = readFileSync("supabase/seed.sql", "utf8");
  await db.exec(seed);
  await db.exec(seed); // running it twice must not add anything

  const { rows } = await db.query<{ label: string; slugs: string[] }>(
    `select st.label, array_agg(s.slug order by s.slug) as slugs
     from public.startup_status_on('2026-12-24') st join public.startups s on s.id = st.startup_id
     group by st.label order by st.label`,
  );
  expect(Object.fromEntries(rows.map((r) => [r.label, r.slugs]))).toEqual({
    active_now: ["abhi", "agentmail", "cargo", "combinely", "goodfin", "helonic", "labric", "liquid-compute",
      "lua-global-inc", "madethis", "million", "mixy", "propexo", "webiny", "wild-moose"],
    founder_moved: ["givefront"],
    seen_past_year: ["apolink", "boundary", "codevisor", "coupl", "edexia", "evidence", "gecko-security", "pinch", "silimate"],
    // Most of these get newer facts from the daily check.
    no_recent_activity: ["alder", "attimet", "automorphic", "autosana", "avelian-health", "averyiq", "awen", "berry",
      "carousel-technologies", "clarm", "cone", "contour", "delfino-ai", "efficient-computation-inc",
      "embedded-labs", "eugit-therapeutics", "icepanel", "integuru", "kite", "pandasai", "recover", "solum-health",
      "starling", "taloflow", "tiny"],
  });
  expect((await db.query("select 1 from public.facts")).rows).toHaveLength(
    JSON.parse(readFileSync("data/facts.json", "utf8")).length,
  );
  await db.close();
});
