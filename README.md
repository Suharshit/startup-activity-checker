# Startup activity checker

Look up an early-stage startup and see whether it is still active, with a dated source for every claim.
The name is a working title.

Built with Next.js, PostgreSQL on Supabase, and Vercel.

## Labels

| Label | Rule |
| --- | --- |
| Active now | The company or a named founder did something public in the last 60 days |
| Founder moved | A used fact shows a founder in a new role, and that founder has not been seen here since |
| Seen in the past year | A founder was named in their role in the last 12 months |
| No recent activity found | None of the above |

The first label that fits is shown. Labels are never typed by hand: the database function
`startup_status_on(date)` works them out from the `facts` table. Activity from before a shutdown does not count,
and neither does a founder who has left. If one founder leaves a startup that is still active, the label stays
"Active now" and the move is shown as a notice at the top of the page.

`record_label_changes()` saves a row in `label_history` whenever a label changes. Keep that history: it cannot be
rebuilt later.

## Which facts go in

`src/lib/fact-rules.ts` decides, with no manual review. A fact must be dated, name the right startup and founder, and
change the answer. Directories and jobs pages do not count, because they repeat other sources. An important change
(founder moved, shutdown, sale, new name) needs a page from someone directly involved, or two independent sites.
Facts that fail are saved with the reason.

## Data

- `data/startups.json` and `data/facts.json`: the first 30 startups, checked on 24 December 2026.
- `npm run seed:build` turns them into `supabase/seed.sql`.
- `supabase/migrations/`: tables, access rules and label rules.

Visitors can read published startups and facts in use. Everything else needs the server's secret key.

## Run it

```bash
npm install
cp .env.example .env.local   # then add the keys from Supabase
npm run dev
npm test
```
