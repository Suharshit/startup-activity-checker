export type Label = "active_now" | "founder_moved" | "seen_past_year" | "no_recent_activity";
export type DatePrecision = "day" | "month" | "year";

export const LABELS: Record<Label, { name: string; meaning: string }> = {
  active_now: {
    name: "Active now",
    meaning: "The company or a founder did something public in the last 60 days. This does not mean it is hiring.",
  },
  founder_moved: {
    name: "Founder moved",
    meaning: "A founder has a new role, and we found no other public activity in the last 60 days.",
  },
  seen_past_year: {
    name: "Seen in the past year",
    meaning: "The company or a founder did something public in the last 12 months. We found nothing from the last 60 days.",
  },
  no_recent_activity: {
    name: "No recent activity found",
    meaning: "We found no dated page that is recent enough. Many healthy startups publish very little.",
  },
};

/** Shows only as much of a date as the source gave. */
export function formatDate(date: string, precision: DatePrecision = "day"): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    year: "numeric",
    ...(precision !== "year" && { month: "long" }),
    ...(precision === "day" && { day: "numeric" }),
  }).format(new Date(`${date}T00:00:00Z`));
}

/** The same date without its year, for places where the year is already clear. */
export function formatDayMonth(date: string, precision: DatePrecision = "day"): string {
  const full = formatDate(date, precision);
  return precision === "year" ? full : full.replace(/ \d{4}$/, "");
}

export const siteName = (url: string) => new URL(url).hostname.replace(/^www\./, "");
