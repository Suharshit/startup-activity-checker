import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const TODAY = "2026-12-24";
let db: PGlite;

beforeAll(async () => {
  db = new PGlite();
  await db.exec("create role anon; create role authenticated; create role service_role bypassrls;");
  for (const file of readdirSync("supabase/migrations").sort()) {
    await db.exec(readFileSync(`supabase/migrations/${file}`, "utf8"));
  }
  await db.exec("grant usage on schema public to anon, authenticated, service_role");
});
afterAll(() => db.close());

beforeEach(async () => {
  await db.exec(`
    truncate public.startups restart identity cascade;
    insert into public.startups (slug, name, published) values ('acme', 'Acme', true), ('secret', 'Secret', false);
    insert into public.founders (startup_id, name) values (1, 'Ada One'), (1, 'Bo Two'), (2, 'Cy Three');`);
});

type Fact = {
  type: string;
  date?: string | null;
  founder?: number | null;
  status?: string;
  startup?: number;
  checked?: string;
};
const addFact = ({ type, date = null, founder = null, status = "used", startup = 1, checked = TODAY }: Fact) =>
  db.query(
    `insert into public.facts (startup_id, founder_id, type, summary, source_url, page_date, date_precision, checked_on, status, reason)
     values ($1, $2, $3, 'Test', 'https://example.com', $4, $5, $6, $7, 'Test')`,
    [startup, founder, type, date, date && "day", checked, status],
  );
const labelOn = async (day = TODAY) =>
  (await db.query<{ label: string }>("select label from public.startup_status_on($1) where startup_id = 1", [day]))
    .rows[0].label;

describe("labels", () => {
  it("says no recent activity when there are no facts", async () => {
    expect(await labelOn()).toBe("no_recent_activity");
  });

  it("is active now up to and including 60 days", async () => {
    await addFact({ type: "company_activity", date: "2026-10-25" });
    expect(await labelOn("2026-12-24")).toBe("active_now");
    expect(await labelOn("2026-12-25")).toBe("seen_past_year");
  });

  it("counts a founder seen in the last 60 days as active now", async () => {
    await addFact({ type: "founder_seen", date: "2026-12-01", founder: 1 });
    expect(await labelOn()).toBe("active_now");
  });

  it("falls back to seen in the past year for a founder, up to 12 months", async () => {
    await addFact({ type: "founder_seen", date: "2025-12-24", founder: 1 });
    expect(await labelOn("2026-12-24")).toBe("seen_past_year");
    expect(await labelOn("2026-12-25")).toBe("no_recent_activity");
  });

  it("falls back to seen in the past year for the company, up to 12 months", async () => {
    await addFact({ type: "company_activity", date: "2025-12-24" });
    expect(await labelOn("2026-12-24")).toBe("seen_past_year");
    expect(await labelOn("2026-12-25")).toBe("no_recent_activity");
  });

  it("ignores left-out and hidden facts, and facts dated after the chosen day", async () => {
    await addFact({ type: "company_activity", date: "2026-12-20", status: "left_out" });
    await addFact({ type: "company_activity", date: "2026-12-19", status: "hidden" });
    await addFact({ type: "company_activity", date: "2026-12-21", status: "older" });
    await addFact({ type: "company_activity", date: "2026-12-18" });
    expect(await labelOn("2026-12-17")).toBe("no_recent_activity");
    expect(await labelOn()).toBe("active_now");
  });

  it("stays active now when one founder leaves a startup that is still active", async () => {
    await addFact({ type: "company_activity", date: "2026-12-20" });
    await addFact({ type: "founder_moved", date: "2026-11-01", founder: 1 });
    expect(await labelOn()).toBe("active_now");
  });

  it("shows founder moved when nothing else happened in the last 60 days", async () => {
    await addFact({ type: "company_activity", date: "2026-08-01" });
    await addFact({ type: "founder_moved", date: "2026-11-01", founder: 1 });
    expect(await labelOn()).toBe("founder_moved");
  });

  it("does not count a founder who left as a sign of activity", async () => {
    await addFact({ type: "founder_seen", date: "2026-12-01", founder: 1 });
    await addFact({ type: "founder_moved", date: "2026-12-20", founder: 1 });
    expect(await labelOn()).toBe("founder_moved");
  });

  it("drops founder moved when that founder was seen in their role later", async () => {
    await addFact({ type: "founder_moved", date: "2026-11-01", founder: 1 });
    await addFact({ type: "founder_seen", date: "2026-12-01", founder: 1 });
    expect(await labelOn()).toBe("active_now");
  });

  it("keeps founder moved when a co-founder was seen more than 60 days ago", async () => {
    await addFact({ type: "founder_moved", date: "2026-09-01", founder: 1 });
    await addFact({ type: "founder_seen", date: "2026-10-01", founder: 2 });
    expect(await labelOn()).toBe("founder_moved");
  });

  it("uses the day it was checked for an undated important change", async () => {
    await addFact({ type: "founder_moved", founder: 1 });
    expect(await labelOn()).toBe("founder_moved");
  });

  it("does not count activity from before a shutdown", async () => {
    await addFact({ type: "company_activity", date: "2026-12-01" });
    await addFact({ type: "shutdown", date: "2026-12-10" });
    expect(await labelOn()).toBe("no_recent_activity");
  });
});

describe("facts the database refuses", () => {
  it("a used fact without a date, unless it is an important change", async () => {
    await expect(addFact({ type: "company_activity" })).rejects.toThrow();
    await expect(addFact({ type: "company_activity", status: "left_out" })).resolves.toBeDefined();
  });

  it("a used founder fact without a founder", async () => {
    await expect(addFact({ type: "founder_seen", date: "2026-12-01" })).rejects.toThrow();
  });

  it("a founder from another startup", async () => {
    await expect(addFact({ type: "founder_seen", date: "2026-12-01", founder: 3 })).rejects.toThrow();
  });

  it("a page dated after the day it was checked", async () => {
    await expect(addFact({ type: "company_activity", date: "2026-12-25" })).rejects.toThrow();
  });
});

describe("label history", () => {
  const record = async (day: string) =>
    (await db.query<{ n: number }>("select public.record_label_changes($1) as n", [day])).rows[0].n;

  it("adds a row only when a published startup's label changes", async () => {
    await addFact({ type: "company_activity", date: "2026-12-01" });
    expect(await record("2026-12-24")).toBe(1);
    expect(await record("2026-12-25")).toBe(0);
    expect(await record("2027-02-15")).toBe(1);
    const { rows } = await db.query("select startup_id, label from public.label_history order by changed_on");
    expect(rows).toEqual([
      { startup_id: 1, label: "active_now" },
      { startup_id: 1, label: "seen_past_year" },
    ]);
  });
});

describe("what visitors can see", () => {
  const asVisitor = async <T,>(run: () => Promise<T>) => {
    await db.exec("set role anon");
    try {
      return await run();
    } finally {
      await db.exec("reset role");
    }
  };

  it("only published startups and used facts", async () => {
    await addFact({ type: "company_activity", date: "2026-12-01" });
    await addFact({ type: "company_activity", date: "2026-12-02", status: "left_out" });
    await addFact({ type: "company_activity", date: "2026-12-03", startup: 2 });
    await asVisitor(async () => {
      expect((await db.query("select slug from public.startups")).rows).toEqual([{ slug: "acme" }]);
      expect((await db.query("select id from public.facts")).rows).toHaveLength(1);
      expect((await db.query("select startup_id from public.startup_status")).rows).toEqual([{ startup_id: 1 }]);
    });
  });

  it.each([
    "select * from public.visitor_requests",
    "select * from public.check_runs",
    "insert into public.visitor_requests (type) values ('mistake')",
    "update public.startups set name = 'Hacked'",
    "delete from public.facts",
    "select public.record_label_changes(current_date)",
  ])("refuses: %s", async (statement) => {
    await asVisitor(() => expect(db.query(statement)).rejects.toThrow(/permission denied/));
  });
});
