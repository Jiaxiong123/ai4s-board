/** 热点榜和今日重点共用：评分 × 4 天半衰期的新鲜度 × 来源数（对数，加一点，不压过高分）。 */
export function boardRank(input: { score: number; ageHours: number; sources: number }): number {
  const score = Number(input.score);
  if (!(score > 0)) return 0;
  const age = Math.max(0, Number(input.ageHours) || 0);
  const sources = Math.max(1, Number(input.sources) || 1);
  return score * 0.5 ** (age / 96) * (1 + Math.log2(sources) * 0.2);
}

export function rankBoard<T extends { score: number; ageHours: number; sources: number }>(items: readonly T[]): T[] {
  return items
    .filter((item) => item.sources >= 1 && item.score > 0)
    .map((item) => ({ item, rank: boardRank(item) }))
    .sort((a, b) => b.rank - a.rank || b.item.score - a.item.score)
    .map((row) => row.item);
}

/** 已按名次排好的列表里，每个来源只留最先出现的一条。 */
export function diversifyBySource<T>(items: readonly T[], sourceOf: (item: T) => string, limit: number): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    const source = sourceOf(item);
    if (seen.has(source)) continue;
    seen.add(source);
    out.push(item);
    if (out.length >= limit) break;
  }
  return out;
}

/** 每个来源最多露出 `visible` 条，其余按来源收起。 */
export function capBySource<T>(items: readonly T[], sourceOf: (item: T) => string, visible = 3): { shown: T[]; hidden: T[] } {
  const counts = new Map<string, number>();
  const shown: T[] = [];
  const hidden: T[] = [];
  for (const item of items) {
    const source = sourceOf(item);
    const n = counts.get(source) ?? 0;
    if (n < visible) {
      counts.set(source, n + 1);
      shown.push(item);
    } else hidden.push(item);
  }
  return { shown, hidden };
}
