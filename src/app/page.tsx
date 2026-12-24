import { Light } from "@/components/light";
import { RequestForm } from "@/components/request-form";
import { Search } from "@/components/search";
import { getStartups } from "@/lib/data";
import { LABELS, type Label } from "@/lib/wording";

const SHOWN: Label[] = ["active_now", "seen_past_year", "no_recent_activity", "founder_moved"];

export default async function Home() {
  const startups = await getStartups();
  return (
    <>
      <section className="bg-band pt-10 pb-12 sm:pt-18 sm:pb-22">
        <div className="gutter">
          <h1 className="text-[clamp(2.625rem,6vw,4.25rem)] leading-[1.04] font-bold tracking-[-0.03em] text-balance">
            Is this startup still plugged in?
          </h1>
          <p className="mt-5 max-w-130 text-[1.1875rem]">
            Look up a small startup and see when it was last publicly active, with a source for every date.
          </p>
        </div>
        <Search startups={startups} />
      </section>
      <section className="gutter pt-11 sm:pt-16">
        <h2 className="mb-5 text-2xl font-bold tracking-tight">What the answers mean</h2>
        <dl className="divide-y divide-line border-y border-line">
          {SHOWN.map((label) => (
            <div key={label} className="grid gap-x-6 gap-y-1 py-4.5 sm:grid-cols-[15rem_1fr]">
              <dt className="flex items-center gap-3 self-start font-semibold">
                <Light label={label} className="size-4.5" />
                {LABELS[label].name}
              </dt>
              <dd className="text-muted">{LABELS[label].meaning}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section className="gutter pt-11 sm:pt-16">
        <h2 className="text-2xl font-bold tracking-tight">Hear when we add more</h2>
        <p className="mt-2 mb-5 max-w-130 text-muted">
          An email when we cover more startups or add something useful, and nothing else. To stop, reply to any of
          them and ask us to delete your address.
        </p>
        <RequestForm
          type="updates"
          inputs={[{ name: "email", label: "Your email" }]}
          button="Keep me posted"
          thanks="Thank you. You are on the list."
        />
      </section>
    </>
  );
}
