"use client";

import Link from "next/link";
import { useState } from "react";
import { searchByName } from "@/lib/search";
import { LABELS, type Label } from "@/lib/wording";

type Item = { slug: string; name: string; batch: string | null; label: Label };

export function Search({ startups }: { startups: Item[] }) {
  const [search, setSearch] = useState("");
  const typed = search.trim();
  const results = searchByName(startups, typed).slice(0, 8);

  return (
    <div>
      <label htmlFor="startup-search" className="mb-2 block font-semibold">
        Startup name
      </label>
      <input
        id="startup-search"
        type="search"
        autoComplete="off"
        placeholder="Try Webiny or Labric"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        className="scheme-light h-14 w-full rounded-lg border-2 border-black bg-white px-4 text-lg text-black placeholder:text-neutral-500 focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-black"
      />
      <p role="status" className="sr-only">
        {typed && (results.length === 1 ? "1 startup found" : `${results.length} startups found`)}
      </p>
      {results.length > 0 && (
        <ul className="mt-3 divide-y divide-neutral-200 overflow-hidden rounded-lg border-2 border-black bg-white text-black">
          {results.map((startup) => (
            <li key={startup.slug}>
              <Link
                href={`/startup/${startup.slug}`}
                className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 px-4 py-2 hover:bg-neutral-100 focus-visible:bg-neutral-100 focus-visible:outline-4 focus-visible:-outline-offset-4 focus-visible:outline-black"
              >
                <span>
                  <span className="font-semibold">{startup.name}</span>{" "}
                  {startup.batch && <span className="text-sm text-neutral-600">YC {startup.batch}</span>}
                </span>
                <span className="text-sm">{LABELS[startup.label].name}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {typed && results.length === 0 && (
        <p className="mt-3 rounded-lg border-2 border-black bg-white p-4 text-black">
          We have not checked “{typed}” yet. That says nothing about the startup itself: we cover{" "}
          {startups.length} so far.
        </p>
      )}
    </div>
  );
}
