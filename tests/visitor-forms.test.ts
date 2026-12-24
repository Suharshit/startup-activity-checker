import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readRequest, TRAP } from "../src/lib/visitor-request";

const read = (fields: Record<string, string>) => {
  const form = new FormData();
  Object.entries(fields).forEach(([name, value]) => form.set(name, value));
  return readRequest(form);
};
const errors = (fields: Record<string, string>) => {
  const result = read(fields);
  return result.ok ? [] : Object.keys(result.errors);
};

describe("what a visitor typed", () => {
  it("accepts each form and tidies what was typed", () => {
    expect(read({ type: "mistake", startup: "acme", message: " Wrong date ", link: "", email: "" })).toEqual({
      ok: true, request: { type: "mistake", startup: "acme", message: "Wrong date", link: null, email: null },
    });
    expect(read({ type: "check_startup", message: "Acme", link: "acme.com/about" })).toMatchObject({
      ok: true, request: { link: "https://acme.com/about", startup: null },
    });
    expect(read({ type: "updates", email: "ada@acme.com", message: "extra" })).toMatchObject({
      ok: true, request: { email: "ada@acme.com", message: null },
    });
  });
  it("asks for what is missing", () => {
    expect(errors({ type: "mistake" })).toEqual(["message"]);
    expect(errors({ type: "check_startup" })).toEqual(["message", "link"]);
    expect(errors({ type: "updates" })).toEqual(["email"]);
  });
  it("refuses addresses that cannot be right or are not safe to open", () => {
    for (const link of ["javascript:alert(1)", "ftp://acme.com", "acme", "http://localhost/x", "a b.com", "https://me:pass@acme.com"]) {
      expect(errors({ type: "check_startup", message: "Acme", link }), link).toEqual(["link"]);
    }
    for (const email of ["ada", "ada@acme", "a@b.com, c@d.com", "ada@acme.com\nBcc: x@y.com"]) {
      expect(errors({ type: "updates", email }), email).toEqual(["email"]);
    }
  });
  it("refuses text that is too long", () => {
    expect(errors({ type: "mistake", message: "a".repeat(2001) })).toEqual(["message"]);
  });
  it("spots programs that fill in the hidden field or make up a form", () => {
    expect(read({ type: "updates", email: "ada@acme.com", [TRAP]: "x" })).toMatchObject({ ok: false, spam: true });
    expect(read({ type: "other" })).toMatchObject({ ok: false, spam: true });
  });
});

describe("saving", () => {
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
      reset role;
      truncate public.startups, public.visitor_requests restart identity cascade;
      insert into public.startups (slug, name, published) values ('acme', 'Acme', true), ('secret', 'Secret', false);
      set role service_role;`);
  });
  const save = async (over: { type?: string; startup?: string | null; email?: string | null; sender?: string } = {}) => {
    const { type = "check_startup", startup = null, email = null, sender = "one" } = over;
    const { rows } = await db.query<{ answer: string }>(
      "select public.add_visitor_request($1, $2, 'Text', null, $3, $4) as answer", [type, startup, email, sender],
    );
    return rows[0].answer;
  };
  const saved = async () => (await db.query("select * from public.visitor_requests order by id")).rows as Record<string, unknown>[];

  it("saves a report with its startup", async () => {
    expect(await save({ type: "mistake", startup: "acme" })).toBe("saved");
    expect(await saved()).toMatchObject([{ type: "mistake", startup_id: 1, message: "Text", status: "new" }]);
    await expect(save({ type: "mistake", startup: "secret" })).rejects.toThrow();
  });
  it("keeps one news sign-up per address and does not say that it was there", async () => {
    expect(await save({ type: "updates", email: "ada@acme.com" })).toBe("saved");
    expect(await save({ type: "updates", email: "ADA@acme.com" })).toBe("saved");
    expect(await saved()).toHaveLength(1);
  });
  it("stops one sender after five messages in an hour, and nobody else", async () => {
    for (let i = 0; i < 5; i++) expect(await save()).toBe("saved");
    expect(await save()).toBe("too_many");
    expect(await save({ sender: "two" })).toBe("saved");
  });
  it("stops everyone after 300 messages in a day", async () => {
    await db.exec("insert into public.visitor_requests (type) select 'check_startup' from generate_series(1, 300)");
    expect(await save()).toBe("too_many");
  });
  it("forgets who sent a message after a day", async () => {
    await db.exec("insert into public.visitor_requests (type, sender, created_at) values ('mistake', 'old', now() - interval '25 hours')");
    await save();
    expect((await saved()).map((r) => r.sender)).toEqual([null, "one"]);
  });
  it("gives visitors no way in", async () => {
    for (const role of ["anon", "authenticated"]) {
      await db.exec(`reset role; set role ${role}`);
      await expect(save()).rejects.toThrow(/permission denied/);
      await expect(saved()).rejects.toThrow(/permission denied/);
    }
  });
});
