import type { Label } from "@/lib/wording";

// How far the plug sits from the socket. The label next to it always says the same thing in words.
// When nothing was found the plug is only an outline, because "not found" must not look like "unplugged".
const GAP: Record<Label, number> = { active_now: 0, seen_past_year: 26, founder_moved: 26, no_recent_activity: 26 };

const BODY = "M112 50 h22 l14 -18 h46 a10 10 0 0 1 10 10 v36 a10 10 0 0 1 -10 10 h-46 l-14 -18 h-22 z";
const cord = (gap: number) => `M${gap - 10} 96 C 40 96 50 60 112 60`;

export function Plug({ label, className }: { label: Label; className?: string }) {
  const gap = GAP[label];
  const unknown = label === "no_recent_activity";
  return (
    <svg viewBox="0 0 320 120" className={className} aria-hidden="true">
      {/* socket */}
      <rect x="212" y="14" width="92" height="92" rx="16" className="fill-white stroke-black" strokeWidth="4" />
      <rect x="226" y="28" width="64" height="64" rx="32" className="fill-neutral-200 stroke-black" strokeWidth="4" />
      <rect x="236" y="42" width="18" height="8" rx="2" className="fill-black" />
      <rect x="236" y="70" width="18" height="8" rx="2" className="fill-black" />
      {/* plug: the pins slide into the socket */}
      <g transform={`translate(${-gap} 0)`}>
        {unknown ? (
          <g fill="none" className="stroke-black" strokeWidth="4" strokeDasharray="9 7">
            <path d={cord(gap)} />
            <path d="M204 46 h34 M204 74 h34" />
            <path d={BODY} />
          </g>
        ) : (
          <>
            <path d={cord(gap)} fill="none" className="stroke-black" strokeWidth="9" />
            <rect x="204" y="42" width="34" height="8" rx="2" className="fill-neutral-500 stroke-black" strokeWidth="2" />
            <rect x="204" y="70" width="34" height="8" rx="2" className="fill-neutral-500 stroke-black" strokeWidth="2" />
            <path d={BODY} className="fill-black" />
            <path d="M150 40 h42 a4 4 0 0 1 4 4 v4 h-46 z" className="fill-neutral-600" />
          </>
        )}
      </g>
    </svg>
  );
}
