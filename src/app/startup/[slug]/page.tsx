import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Fragment } from "react";
import { Cord } from "@/components/cord";
import { Light } from "@/components/light";
import { RequestForm } from "@/components/request-form";
import { lastShipped, recentActivity } from "@/lib/activity";
import { yearBefore } from "@/lib/cord";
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
  const shipped = lastShipped(startup.facts);
  const recent = recentActivity(startup.facts, yearBefore(startup.today));

  return (
    <article>
      <div className="gutter bg-band pt-5 pb-8 sm:pt-10 sm:pb-12">
        <h1 className="text-xl font-semibold">
          {startup.name}
          {startup.batch && <span className="font-normal"> YC {startup.batch}</span>}
        </h1>
        <p className="mt-2.5 flex gap-3.5 text-[clamp(2.375rem,6vw,4rem)] leading-[1.04] font-bold tracking-[-0.03em] sm:gap-5">
          <span className="flex h-[1.04em] items-center">
            <Light label={startup.label} className="size-7.5 sm:size-10.5" />
          </span>
          <span className="min-w-0 text-balance">{LABELS[startup.label].name}</span>
        </p>
        <p className="mt-4 max-w-135">{LABELS[startup.label].meaning}</p>
        <Cord today={startup.today} founderSeen={founderSeen} companyActive={companyActive} />
      </div>

      <div className="gutter pt-10">
        {notices.length > 0 && (
          <section aria-labelledby="notices" className="pb-8">
            <h2 id="notices" className="text-[1.1875rem] font-bold">
              Worth knowing first
            </h2>
            <ul className="mt-1.5 space-y-3">
              {notices.map((fact) => (
                <li key={fact.id}>
                  {fact.summary}
                  {fact.date && <> ({formatDate(fact.date, fact.precision ?? "day")})</>}. <Source fact={fact} />
                </li>
              ))}
            </ul>
          </section>
        )}

        <dl className="divide-y divide-line border-y border-line">
          <Seen title="Founder last seen" fact={founderSeen} missing="No dated page naming a founder was found" />
          <Seen title="Company last active" fact={companyActive} missing="No dated company activity was found" />
          {shipped && shipped.id !== companyActive?.id && <Seen title="Latest release we found" fact={shipped} missing="" />}
        </dl>

        {recent.length > 1 && (
          <section aria-labelledby="recent" className="pt-10">
            <h2 id="recent" className="text-2xl font-bold tracking-tight">
              Recent activity
            </h2>
            <ul className="mt-3">
              {recent.map((fact) => (
                <li key={fact.id} className="grid gap-x-6 py-2.5 sm:grid-cols-[12.5rem_1fr]">
                  <span className="text-muted">{formatDate(fact.date!, fact.precision ?? "day")}</span>
                  <span className="min-w-0 wrap-anywhere">
                    <External href={fact.sourceUrl}>{fact.title ?? fact.summary}</External>
                    <span className="text-muted"> {siteName(fact.sourceUrl)}</span>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <p className="mt-6 text-muted">
          {startup.founders.length > 0 && (
            <>
              Founders we looked for:{" "}
              {startup.founders.map(({ name, linkedin }, i) => (
                <Fragment key={name}>
                  {i > 0 && ", "}
                  {name}
                  {linkedin && (
                    <>
                      {" "}
                      (
                      <External href={linkedin}>
                        <span className="sr-only">{name} on </span>LinkedIn
                      </External>
                      )
                    </>
                  )}
                </Fragment>
              ))}
              .{" "}
            </>
          )}
          {startup.lastCheckedOn && <>Last checked on {formatDate(startup.lastCheckedOn)}.</>}
        </p>
        <ul className="mt-3 flex flex-wrap items-center gap-x-7 gap-y-1 font-medium">
          {startup.website && (
            <li>
              <External href={startup.website}>{siteName(startup.website)}</External>
            </li>
          )}
          <li>
            <External href={`https://www.ycombinator.com/companies/${startup.slug}`}>YC page</External>
          </li>
          <li>
            <Link href="/" className="inline-flex min-h-11 items-center underline underline-offset-4 hover:text-lit">
              Look up another startup
            </Link>
          </li>
        </ul>

        <details className="mt-8 border-t border-line pt-3">
          <summary className="min-h-11 cursor-pointer py-2 font-semibold hover:text-lit">Report a mistake on this page</summary>
          <p className="mt-2 mb-5 max-w-130 text-muted">
            We correct a page when a public source shows the mistake, so a link helps most.
          </p>
          <RequestForm
            type="mistake"
            hidden={{ startup: startup.slug }}
            inputs={[
              { name: "message", label: "What is wrong?" },
              { name: "link", label: "A page that shows it", optional: true },
              { name: "email", label: "Your email", optional: true, hint: "We will only use it if we have a question." },
            ]}
            button="Send report"
            thanks="Thank you. We will compare your report with public sources."
          />
        </details>
      </div>
    </article>
  );
}

function Seen({ title, fact, missing }: { title: string; fact?: Fact; missing: string }) {
  return (
    <div className="grid gap-1 py-5 sm:grid-cols-[12.5rem_1fr] sm:gap-6">
      <dt className="font-semibold">{title}</dt>
      <dd>
        {fact?.date ? (
          <>
            <p className="text-2xl font-bold tracking-tight">{formatDate(fact.date, fact.precision ?? "day")}</p>
            <p className="mt-1">
              {fact.title ? `${fact.summary}: “${fact.title}”` : fact.summary}
              {!/[.!?]$/.test(fact.title ?? "") && "."} <Source fact={fact} />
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
    <a href={href} target="_blank" rel="noreferrer" className="py-2 underline underline-offset-4 hover:text-lit">
      {children}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}
