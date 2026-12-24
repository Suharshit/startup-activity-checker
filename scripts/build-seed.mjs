// Turns data/startups.json and data/facts.json into supabase/seed.sql.
// Usage: npm run seed:build
import { readFileSync, writeFileSync } from "node:fs";

const startups = JSON.parse(readFileSync("data/startups.json", "utf8"));
const facts = JSON.parse(readFileSync("data/facts.json", "utf8"));

const text = (value) => (value == null ? "null" : `'${String(value).replaceAll("'", "''")}'`);
const number = (value) => (value == null ? "null" : Number(value));

const slugs = new Set(startups.map((s) => s.slug));
for (const fact of facts) {
  if (!slugs.has(fact.startup)) throw new Error(`Unknown startup: ${fact.startup}`);
  const startup = startups.find((s) => s.slug === fact.startup);
  if (fact.founder && !startup.founders.some((f) => f.name === fact.founder)) {
    throw new Error(`Unknown founder of ${fact.startup}: ${fact.founder}`);
  }
}

const startupRows = startups.map((s) =>
  `  (${[number(s.yc_id), text(s.slug), text(s.name), text(s.website), text(s.yc_batch), text(s.yc_status), number(s.team_size), "true", text(s.last_checked_on)].join(", ")})`);
const founderRows = startups.flatMap((s) =>
  s.founders.map((f) => `  (${[text(s.slug), text(f.name), text(f.role)].join(", ")})`));

// "2026-12" means the month is known but not the day, so the first day is used.
function dated(value) {
  if (!value) return [null, null];
  const precision = { 4: "year", 7: "month", 10: "day" }[value.length];
  return [value.padEnd(10, "-01"), precision];
}
const factRows = facts.map((f) => {
  const [date, precision] = dated(f.date);
  return `  (${[text(f.startup), text(f.founder), text(f.type), text(f.summary), text(f.source), text(date), text(precision), text(f.checked), text(f.status), text(f.reason)].join(", ")})`;
});

writeFileSync("supabase/seed.sql", `-- Built by scripts/build-seed.mjs. Edit the files in data/ instead.
-- Safe to run twice: existing rows are kept.
insert into public.startups (yc_id, slug, name, website, yc_batch, yc_status, team_size, published, last_checked_on) values
${startupRows.join(",\n")}
on conflict (slug) do nothing;

insert into public.founders (startup_id, name, yc_role)
select s.id, v.name, v.role
from (values
${founderRows.join(",\n")}
) as v (slug, name, role)
join public.startups s on s.slug = v.slug
on conflict (startup_id, name) do nothing;

insert into public.facts
  (startup_id, founder_id, type, summary, source_url, page_date, date_precision, checked_on, status, reason)
select s.id, f.id, v.type, v.summary, v.source_url, v.page_date::date, v.date_precision, v.checked_on::date, v.status, v.reason
from (values
${factRows.join(",\n")}
) as v (slug, founder, type, summary, source_url, page_date, date_precision, checked_on, status, reason)
join public.startups s on s.slug = v.slug
left join public.founders f on f.startup_id = s.id and f.name = v.founder
on conflict do nothing;
`);
console.log(`${startups.length} startups, ${founderRows.length} founders, ${facts.length} facts`);
