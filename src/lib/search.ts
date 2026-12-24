const plain = (text: string) =>
  text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

/** Matches part of a name, ignoring case, spaces and punctuation. Names that start with the search come first. */
export function searchByName<T extends { name: string }>(items: T[], search: string): T[] {
  const wanted = plain(search);
  if (!wanted) return [];
  return items
    .map((item) => ({ item, at: plain(item.name).indexOf(wanted) }))
    .filter(({ at }) => at >= 0)
    .sort((a, b) => Number(a.at > 0) - Number(b.at > 0) || a.item.name.localeCompare(b.item.name))
    .map(({ item }) => item);
}
