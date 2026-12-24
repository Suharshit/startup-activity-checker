import { cordMarkers, yearBefore } from "@/lib/cord";
import type { Fact } from "@/lib/data";
import { formatDate, formatDayMonth } from "@/lib/wording";

/** The past 12 months as a power cord: solid up to the last date we found, dashed from there to today. */
export function Cord({ today, founderSeen, companyActive }: { today: string; founderSeen?: Fact; companyActive?: Fact }) {
  const markers = cordMarkers(today, founderSeen, companyActive);
  const end = Math.max(0, ...markers.map((m) => m.at));
  const spoken = markers.map((m) => `${m.who} last seen ${formatDate(m.fact.date!, m.fact.precision ?? "day")}`);

  return (
    <div
      role="img"
      aria-label={`The past 12 months. ${spoken.join(". ") || "No dated activity found"}.`}
      className="mt-7 sm:mt-10"
    >
      <div className="flex items-center">
        <div className="relative h-19 min-w-0 flex-1">
          <div className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 bg-[repeating-linear-gradient(90deg,var(--foreground)_0_7px,transparent_7px_16px)]" />
          <div
            className="absolute left-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-foreground"
            style={{ width: `${end}%` }}
          />
          {markers.map((m, i) => (
            <div key={m.who}>
              <span
                className={`absolute text-[0.9375rem] leading-5 whitespace-nowrap ${i === 0 ? "top-0" : "bottom-0"}`}
                style={m.at > 50 ? { right: `${100 - m.at}%` } : { left: `${m.at}%` }}
              >
                <span className="font-semibold">{m.who}</span> {formatDayMonth(m.fact.date!, m.fact.precision ?? "day")}
              </span>
              <span
                className={`absolute top-1/2 size-4 -translate-1/2 rounded-full ring-4 ring-band ${m.recent ? "bg-lit" : "bg-foreground"}`}
                style={{ left: `${m.at}%` }}
              />
            </div>
          ))}
        </div>
        <svg viewBox="0 0 44 44" className="size-11 shrink-0">
          <rect x="2" y="2" width="40" height="40" rx="11" className="fill-background stroke-foreground" strokeWidth="3" />
          <circle cx="16" cy="22" r="3" className="fill-foreground" />
          <circle cx="28" cy="22" r="3" className="fill-foreground" />
        </svg>
      </div>
      <div className="mt-2.5 flex justify-between text-sm">
        <span>{formatDate(yearBefore(today), "month")}</span>
        <span>Today</span>
      </div>
    </div>
  );
}
