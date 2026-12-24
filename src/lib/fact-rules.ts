// Decides which facts go in. There is no manual review, so every fact passes through here.
// A fact must be dated, be about the right startup and founder, and change the answer.

export type FactType = "founder_seen" | "company_activity" | "founder_moved" | "shutdown" | "sale" | "new_name";

/** Who published the page. "directory" covers listings and jobs pages that repeat other sources. */
export type SourceKind = "company" | "founder" | "new_employer" | "independent" | "directory";

/** A possible fact, with what was seen on its page. Dates are YYYY-MM-DD. */
export type Candidate = {
  type: FactType;
  founder: string | null;
  sourceUrl: string;
  sourceKind: SourceKind;
  linkOpens: boolean;
  /** Null when the page shows no date. */
  pageDate: string | null;
  checkedOn: string;
  /** Set when the page's date cannot be trusted, for example because it updates itself. */
  dateDoubt?: string;
  namesStartup: boolean;
  namesFounder: boolean;
};

/** What the facts already in use say about the startup. */
export type Known = {
  founderLastSeen: Record<string, string>;
  companyLastActive: string | null;
  changes: { type: FactType; founder: string | null; date: string }[];
};

export type Decision = { /** "older" passed every test, but something newer is already in use. */ status: "used" | "older" | "left_out"; reason: string };

const CLOSE_SOURCES: SourceKind[] = ["company", "founder", "new_employer"];

export const isImportant = (type: FactType) => type !== "founder_seen" && type !== "company_activity";
const needsFounder = (type: FactType) => type === "founder_seen" || type === "founder_moved";

/** A live page without a date may still prove an important change, so the day it was checked counts. */
const dateOf = (c: Candidate) => c.pageDate ?? (isImportant(c.type) ? c.checkedOn : null);

const leaveOut = (reason: string): Decision => ({ status: "left_out", reason });
const older = (reason: string): Decision => ({ status: "older", reason });
const putIn = (reason: string): Decision => ({ status: "used", reason });

const latest = (dates: string[]) => dates.reduce<string | null>((a, b) => (a && a > b ? a : b), null);

/** Tests 1 and 2. Returns why the page fails, or null when it passes. */
function pageProblem(c: Candidate): string | null {
  if (!c.linkOpens) return "The link does not open";
  if (!dateOf(c)) return "The page has no date";
  if (c.pageDate && c.pageDate > c.checkedOn) return "The page is dated in the future";
  if (c.dateDoubt) return c.dateDoubt;
  if (c.sourceKind === "directory") return "A directory or jobs page only repeats other sources";
  if (!c.namesStartup) return "The page does not mention the startup";
  if (needsFounder(c.type) && !(c.founder && c.namesFounder)) return "The page does not give the founder's full name";
  return null;
}

const site = (url: string) => new URL(url).hostname.replace(/^www\./, "");

const sameChange = (a: { type: FactType; founder: string | null }, b: { type: FactType; founder: string | null }) =>
  a.type === b.type && a.founder === b.founder;

/** Decides every candidate found for one startup. Decisions come back in the same order. */
export function decideFacts(candidates: Candidate[], known: Known): Decision[] {
  const problems = new Map(candidates.map((c) => [c, pageProblem(c)]));
  const sound = candidates.filter((c) => !problems.get(c));
  const decisions = new Map<Candidate, Decision>();
  for (const [c, problem] of problems) if (problem) decisions.set(c, leaveOut(problem));

  // Newest first, so an older page never goes in just because it was found first.
  sound.sort((a, b) => dateOf(b)!.localeCompare(dateOf(a)!));

  // Every sound sighting counts here, even one that is not shown, because it can disprove a move.
  const seenOn = (founder: string | null) =>
    latest([
      ...(founder && known.founderLastSeen[founder] ? [known.founderLastSeen[founder]] : []),
      ...sound.filter((c) => c.type === "founder_seen" && c.founder === founder).map((c) => c.pageDate!),
    ]);

  let founderLast = latest(Object.values(known.founderLastSeen));
  let companyLast = known.companyLastActive;
  const changes = [...known.changes];
  const disproved = new Set<string>();

  for (const c of sound) {
    if (c.type === "founder_seen") {
      const move = latest(changes.filter((k) => k.type === "founder_moved" && k.founder === c.founder).map((k) => k.date));
      const disprovesMove =
        move !== null && c.pageDate! >= move && (known.founderLastSeen[c.founder!] ?? "") < move && !disproved.has(c.founder!);
      if (!founderLast || c.pageDate! > founderLast) {
        founderLast = c.pageDate;
        decisions.set(c, putIn("Sets the date a founder was last seen"));
      } else if (disprovesMove) {
        decisions.set(c, putIn("Shows the founder in their role after an earlier report that they had left"));
      } else {
        decisions.set(c, older("Not newer than a founder fact already in use"));
      }
      if (disprovesMove) disproved.add(c.founder!);
    } else if (c.type === "company_activity") {
      if (companyLast && c.pageDate! <= companyLast) {
        decisions.set(c, older("Not newer than a company fact already in use"));
      } else {
        companyLast = c.pageDate;
        decisions.set(c, putIn("Sets the date the company was last active"));
      }
    }
  }

  // People directly involved come first, so weaker sources do not repeat what they already confirm.
  const important = sound.filter((c) => isImportant(c.type));
  for (const c of important.filter((c) => CLOSE_SOURCES.includes(c.sourceKind))) {
    decisions.set(c, decideImportant(c, () => putIn("Important change, confirmed by someone directly involved")));
  }
  for (const c of important.filter((c) => !CLOSE_SOURCES.includes(c.sourceKind))) {
    decisions.set(c, decideImportant(c, () => {
      const sites = new Set(
        important.filter((o) => sameChange(o, c) && o.sourceKind === "independent").map((o) => site(o.sourceUrl)),
      );
      return sites.size >= 2
        ? putIn("Important change, confirmed by two independent sources")
        : leaveOut("An important change needs a page from someone directly involved, or two independent sources");
    }));
  }
  return candidates.map((c) => decisions.get(c)!);

  function decideImportant(c: Candidate, checkProof: () => Decision): Decision {
    const lastSeen = c.type === "founder_moved" ? seenOn(c.founder) : null;
    if (lastSeen && dateOf(c)! <= lastSeen) {
      return leaveOut("The founder was seen in their role on or after this date");
    }
    // A move that was disproved by a later sighting may be reported again.
    if (changes.some((k) => sameChange(k, c) && !(lastSeen && lastSeen >= k.date))) {
      return leaveOut("This change is already known");
    }
    const decision = checkProof();
    if (decision.status === "used" && CLOSE_SOURCES.includes(c.sourceKind)) {
      changes.push({ type: c.type, founder: c.founder, date: dateOf(c)! });
    }
    return decision;
  }
}

const plain = (text: string) =>
  text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Whether a page's text contains a full name as whole words, ignoring case, accents and punctuation. */
export function mentions(pageText: string, name: string): boolean {
  const wanted = plain(name);
  return wanted !== "" && ` ${plain(pageText)} `.includes(` ${wanted} `);
}
