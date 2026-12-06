export interface Milestone { date: string; kind: string; title: string; url: string }

const START = 20;
const STEP = 100;
const YEAR = 64;

/** "2023" → 2023年, "2023-06" → 6月, "2023-06-12" → 6月12日：年份写在轴上。 */
export function when(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  return month ? `${month}月${day ? `${day}日` : ""}` : `${year}年`;
}

/** 每件事在轴上的位置：按时间往右排，同一行的卡片不重叠，新的一年先留出写年份的地方。 */
export function layout(items: readonly Milestone[], card: number) {
  const placed: Array<{ item: Milestone; x: number; up: boolean }> = [];
  const years: Array<{ year: string; x: number }> = [];
  const free = { up: START, down: START };
  let x = START - STEP;
  for (const item of items) {
    const up = item.kind === "药物" || item.kind === "技术";
    const year = item.date.slice(0, 4);
    const row = up ? "up" : "down";
    x = Math.max(x + STEP, free[row]);
    if (years.at(-1)?.year !== year) {
      years.push({ year, x });
      x += YEAR;
    }
    placed.push({ item, x, up });
    free[row] = x + card + 10;
  }
  return { placed, years, width: Math.max(free.up, free.down) + 60 };
}
