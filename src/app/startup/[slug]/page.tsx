import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Plug } from "@/components/plug";
import { getStartup, getStartups, type Fact } from "@/lib/data";
import { currentNotices } from "@/lib/notices";
import { formatDate, LABELS, siteName } from "@/lib/wording";

export async function generateStaticParams() {
  return (await getStartups()).map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: PageProps<"/startup/[slug]">): Promise<Metadata> {
  const startup = await getStartup((await params).slug);
  if (!startup) return { title: "Startup not found" };
  return {
    title: `Is ${startup.name} still active?`,
    description: `${startup.name}: ${LABELS[startup.label].name}. See the dates and sources.`,
  };
}

export default async function StartupPage({ params }: PageProps<"/startup/[slug]">) {
  const startup = await getStartup((await params).slug);
  if (!startup) notFound();

  const notices = currentNotices(startup.facts);
  const founderSeen = startup.facts.find((f) => f.type === "founder_seen");
  const companyActive = startup.facts.find((f) => f.type === "company_activity");

  return (
    <article>
      <div className="bg-plug text-black">
        <div className="mx-auto grid max-w-3xl items-end gap-6 px-5 pt-6 pb-10 sm:grid-cols-[1fr_16rem]">
          <div>
            <h1 className="text-xl font-semibold">
              {startup.name}
              {startup.batch && <span className="font-normal"> · YC {startup.batch}</span>}
            </h1>
            <p className="mt-2 text-4xl leading-tight font-extrabold text-balance sm:text-5xl">
              {LABELS[startup.label].name}
            </p>
            <p className="mt-3 max-w-lg">{LABELS[startup.label].meaning}</p>
          </div>
          <Plug label={startup.label} className="order-first w-full max-w-64 sm:order-none" />
        </div>
      </div>

      <div className="mx-auto max-w-3xl px-5">
        {notices.length > 0 && (
          <section aria-labelledby="notices" className="mt-8 rounded-lg border-2 border-foreground p-5">
            <h2 id="notices" className="text-lg font-bold">
              Worth knowing first
            </h2>
            <ul className="mt-2 space-y-3">
              {notices.map((fact) => (
                <li key={fact.id}>
                  {fact.summary}. <Source fact={fact} />
                </li>
              ))}
            </ul>
          </section>
        )}

        <dl className="mt-8 divide-y divide-line border-y border-line">
          <Seen title="Founder last seen" fact={founderSeen} missing="No dated page naming a founder was found" />
          <Seen title="Company last active" fact={companyActive} missing="No dated company activity was found" />
        </dl>

        <p className="mt-6 text-muted">
          {startup.founders.length > 0 && <>Founders we looked for: {startup.founders.join(", ")}. </>}
          {startup.lastCheckedOn && <>Last checked on {formatDate(startup.lastCheckedOn)}.</>}
        </p>
        <ul className="mt-6 flex flex-wrap gap-x-6 gap-y-2">
          {startup.website && (
            <li>
              <External href={startup.website}>{siteName(startup.website)}</External>
            </li>
          )}
          <li>
            <External href={`https://www.ycombinator.com/companies/${startup.slug}`}>YC page</External>
          </li>
          <li>
            <Link href="/" className="underline underline-offset-4">
              Look up another startup
            </Link>
          </li>
        </ul>
      </div>
    </article>
  );
}

function Seen({ title, fact, missing }: { title: string; fact?: Fact; missing: string }) {
  return (
    <div className="grid gap-1 py-5 sm:grid-cols-[12rem_1fr] sm:gap-6">
      <dt className="font-semibold">{title}</dt>
      <dd>
        {fact?.date ? (
          <>
            <p className="text-2xl font-bold">{formatDate(fact.date, fact.precision ?? "day")}</p>
            <p className="mt-1">
              {fact.summary}. <Source fact={fact} />
            </p>
          </>
        ) : (
          <p className="text-muted">{missing}</p>
        )}
      </dd>
    </div>
  );
}

function Source({ fact }: { fact: Fact }) {
  return (
    <span className="text-muted">
      Source: <External href={fact.sourceUrl}>{siteName(fact.sourceUrl)}</External>
      {!fact.date && <>, checked on {formatDate(fact.checkedOn)}</>}
    </span>
  );
}

function External({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="underline underline-offset-4">
      {children}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}
