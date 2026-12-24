# Still Plugged

Look up an early-stage startup and see whether it is still active, with a dated source for every claim.

Built with Next.js, PostgreSQL on Supabase, and Vercel.

## Labels

| Label | Rule |
| --- | --- |
| Active now | The company or a named founder did something public in the last 60 days |
| Founder moved | A used fact shows a founder in a new role, and that founder has not been seen here since |
| Seen in the past year | The company or a founder did something public in the last 12 months |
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

A fact that passes but is not the newest is saved as `older`. It appears under "Recent activity" and never counts
towards a label. "Latest release we found" goes by a page's address and title (`src/lib/activity.ts`).

## Data

- `data/startups.json` and `data/facts.json`: the 50 startups, picked at random from YC's list (active, 2 to 10 people,
  2021 to 2025 batches), and the facts found by hand on 24 December 2026.
- `npm run seed:build` turns them into `supabase/seed.sql`.
- `supabase/migrations/`: tables, access rules and label rules.

Visitors can read published startups and facts in use. Everything else needs the server's secret key.

## Daily check

`.github/workflows/daily-check.yml` runs `daily-check/index.ts` every morning at about 06:47 in India. For each startup it reads:

- the company's own site: its newest posts, found through its blog, feed or sitemap, and its changelog;
- its YC page, for founders who left, for companies listed as inactive or acquired, and for the addresses of the founders'
  LinkedIn profiles. The site links to those profiles, and nothing ever opens them;
- the npm packages and App Store apps that a fact in use already links to. Test builds do not count.

It follows robots.txt, waits a second between requests to the same site, and never opens LinkedIn. What it finds goes
through `src/lib/fact-rules.ts`. It doubts dates when three or more posts share a day, and any others within a week of
that day, because some sites put new dates on old posts. If a site cannot be read, its facts stay as they were.

`node daily-check/index.ts` is a trial that saves nothing. `--save` writes to the database and needs
`SUPABASE_SECRET_KEY`, which is kept only in the repository's GitHub secrets. A push to the `daily-check` branch runs
the trial on GitHub. The logs are public, so a claim that a founder left or a company closed is not printed until it
is proven.

GitHub turns the schedule off after 60 days without any activity in a public repository.

## Visitor forms

"Report a mistake", "Ask us to check it" and the news sign-up all go through `src/app/actions.ts` into the
`visitor_requests` table. Nothing a visitor sends changes a page. Only the server can write or read the table, so the
site needs `SUPABASE_SECRET_KEY` in Vercel. One sender can send 5 messages an hour, and the site takes 300 a day. To
count per sender, a scrambled code of their address is kept. It changes every day and is cleared by the first message
that comes in after a day.

## Run it

```bash
npm install
cp .env.example .env.local   # then add the keys from Supabase
npm run dev
npm test
```
