import type { Fact } from "./data";
import { isImportant } from "./fact-rules";

const when = (fact: Fact) => fact.date ?? fact.checkedOn;

/** Important changes to show at the top of a page. A move is dropped once that founder is seen in their role again. */
export function currentNotices(facts: Fact[]): Fact[] {
  return facts.filter(
    (fact) =>
      isImportant(fact.type) &&
      !(
        fact.type === "founder_moved" &&
        facts.some((f) => f.type === "founder_seen" && f.founderId === fact.founderId && when(f) >= when(fact))
      ),
  );
}
