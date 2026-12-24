import { Plug } from "@/components/plug";
import { Search } from "@/components/search";
import { getStartups } from "@/lib/data";
import { LABELS, type Label } from "@/lib/wording";

const SHOWN: Label[] = ["active_now", "seen_past_year", "no_recent_activity", "founder_moved"];

export default async function Home() {
  const startups = await getStartups();
  return (
    <>
      <section className="bg-plug text-black">
        <div className="mx-auto max-w-3xl px-5 pt-6 pb-14">
          <Plug label="active_now" className="mb-6 w-full max-w-xs" />
          <h1 className="text-4xl leading-tight font-extrabold text-balance sm:text-5xl">
            Is this startup still plugged in?
          </h1>
          <p className="mt-4 mb-8 max-w-xl text-lg">
            Look up a small startup and see when it was last publicly active, with a source for every date.
          </p>
          <Search startups={startups} />
        </div>
      </section>
      <section className="mx-auto max-w-3xl px-5 pt-12">
        <h2 className="text-2xl font-bold">What the answers mean</h2>
        <dl className="mt-4 divide-y divide-line">
          {SHOWN.map((label) => (
            <div key={label} className="grid gap-1 py-4 sm:grid-cols-[14rem_1fr] sm:gap-6">
              <dt className="font-semibold">{LABELS[label].name}</dt>
              <dd className="text-muted">{LABELS[label].meaning}</dd>
            </div>
          ))}
        </dl>
      </section>
    </>
  );
}
