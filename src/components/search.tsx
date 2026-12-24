"use client";

import Link from "next/link";
import { useState } from "react";
import { Light } from "@/components/light";
import { RequestForm } from "@/components/request-form";
import { searchByName } from "@/lib/search";
import { LABELS, type Label } from "@/lib/wording";

type Item = { slug: string; name: string; batch: string | null; label: Label };

// One startup for each of the three common answers.
const EXAMPLES = ["madethis", "gecko-security", "cone"];

export function Search({ startups }: { startups: Item[] }) {
  const [search, setSearch] = useState("");
  const typed = search.trim();
  const results = searchByName(startups, typed).slice(0, 8);
  const examples = startups.filter((s) => EXAMPLES.includes(s.slug));

  return (
    <div className="mt-10">
      <div className="grid grid-cols-[var(--gutter)_minmax(0,1fr)_var(--gutter)] items-center">
        {/* the cord runs from the edge of the screen into the search box */}
        <div aria-hidden="true" className="h-1.5 bg-foreground" />
        <div className="flex h-17 overflow-hidden rounded-[0.875rem] border-2 border-foreground bg-background focus-within:outline-3 focus-within:outline-offset-3 focus-within:outline-lit">
          <label htmlFor="startup-search" className="flex w-16.5 shrink-0 items-center justify-center bg-foreground">
            <span className="sr-only">Startup name</span>
            <svg
              viewBox="0 0 26 26"
              fill="none"
              strokeWidth="2.6"
              strokeLinecap="round"
              className="size-6.5 stroke-band"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="7.5" />
              <path d="m17 17 5.5 5.5" />
            </svg>
          </label>
          <input
            id="startup-search"
            type="search"
            autoComplete="off"
            placeholder="Startup name"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="min-w-0 flex-1 bg-transparent px-5 text-xl font-medium outline-none placeholder:text-muted"
          />
        </div>
      </div>
      <div className="gutter">
        <p role="status" className="sr-only">
          {typed && (results.length === 1 ? "1 startup found" : `${results.length} startups found`)}
        </p>
        {examples.length > 0 && !typed && (
          <p className="mt-3 flex flex-wrap items-center gap-x-5">
            Try
            {examples.map((startup) => (
              <Link
                key={startup.slug}
                href={`/startup/${startup.slug}`}
                className="inline-flex min-h-11 items-center font-medium underline underline-offset-4 hover:text-lit"
              >
                {startup.name}
              </Link>
            ))}
          </p>
        )}
        {results.length > 0 && (
          <ul className="mt-3 divide-y divide-line overflow-hidden rounded-[0.875rem] bg-background">
            {results.map((startup) => (
              <li key={startup.slug}>
                <Link
                  href={`/startup/${startup.slug}`}
                  className="flex min-h-14 flex-wrap items-center justify-between gap-x-5 px-5 py-2.5 hover:underline focus-visible:-outline-offset-3"
                >
                  <span>
                    <span className="font-semibold">{startup.name}</span>{" "}
                    {startup.batch && <span className="text-[0.9375rem] text-muted">YC {startup.batch}</span>}
                  </span>
                  <span className="flex items-center gap-2 text-[0.9375rem]">
                    <Light label={startup.label} className="size-3.5" />
                    {LABELS[startup.label].name}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {typed && results.length === 0 && (
          <div className="mt-4">
            <p>
              We have not checked “{typed}” yet. That says nothing about the startup itself: we cover {startups.length} so
              far.
            </p>
            <h2 className="mt-6 mb-4 text-[1.1875rem] font-bold">Ask us to check it</h2>
            <RequestForm
              key={typed}
              type="check_startup"
              hidden={{ message: typed }}
              inputs={[
                { name: "link", label: "The startup’s website" },
                { name: "email", label: "Your email", optional: true, hint: "We will only use it to tell you when it is checked." },
              ]}
              button="Ask for a check"
              thanks={`Thank you. “${typed}” is on our list.`}
            />
          </div>
        )}
      </div>
    </div>
  );
}
