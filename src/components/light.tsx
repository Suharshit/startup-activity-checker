import type { Label } from "@/lib/wording";

// A power light for each label. The label next to it always says the same thing in words.
// "Nothing found" is a dashed outline, never a light that is off or red, because it is not a bad sign.
export function Light({ label, className }: { label: Label; className?: string }) {
  return (
    <svg viewBox="0 0 20 20" className={`shrink-0 ${className}`} aria-hidden="true">
      {label === "active_now" ? (
        <circle cx="10" cy="10" r="8.5" className="fill-lit" />
      ) : (
        <circle
          cx="10"
          cy="10"
          r="7.5"
          fill="none"
          className="stroke-foreground"
          strokeWidth="2.4"
          strokeDasharray={label === "no_recent_activity" ? "3.6 2.29" : undefined}
        />
      )}
      {label === "seen_past_year" && <path d="M10 2.5a7.5 7.5 0 0 1 0 15z" className="fill-foreground" />}
      {label === "founder_moved" && (
        <path d="M6 10h7M10.4 6.8 13.6 10l-3.2 3.2" fill="none" className="stroke-foreground" strokeWidth="2" />
      )}
    </svg>
  );
}
