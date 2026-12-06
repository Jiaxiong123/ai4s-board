// 关注的条目：存什么、怎么和现在比。纯函数，Watch.tsx 用。
import type { HotBoard, HotRow } from "@aihot/companies/hot";

export type Tab = "drugs" | "models" | "papers";

/** 关注那一刻（或上次点「都看过了」时）的样子，拿来和现在比。gone：点「都看过了」时它已经不在榜上，不再提醒。 */
export interface WatchSnap { href: string; name: string; tab: Tab; rank: number; score: number; next: string; related: string; gone?: boolean }

const TABS = new Set<string>(["drugs", "models", "papers"]);

export function parseWatch(raw: unknown): WatchSnap[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item): WatchSnap[] => {
    const row = item as Partial<WatchSnap> | null;
    if (!row || typeof row.href !== "string" || !/^\/(?!\/)/.test(row.href) || typeof row.name !== "string" || !TABS.has(String(row.tab))) return [];
    return [{ href: row.href, name: row.name, tab: row.tab as Tab, rank: Number(row.rank) || 0, score: Number(row.score) || 0, next: String(row.next ?? ""), related: String(row.related ?? ""), ...(row.gone === true ? { gone: true } : {}) }];
  }).slice(0, 200);
}

/** 只用来比较的看点指纹，不显示。 */
const nextOf = (row: HotRow) => row.next ? `${row.next.date}|${row.next.label}|${row.next.kind}` : "";

export function snapOf(row: HotRow, rank: number, tab: Tab): WatchSnap {
  return { href: row.href, name: row.name, tab, rank, score: row.score, next: nextOf(row), related: row.related ?? "" };
}

export type Change =
  | { kind: "rank"; from: number; to: number }
  | { kind: "score"; from: number; to: number }
  | { kind: "next"; next: HotRow["next"] }
  | { kind: "related"; text: string }
  | { kind: "back" };

/** 和关注时比，变了哪几样；条目不在候选里了返回 null。board 必须是真取到的榜（取不到时页面不调用）。
 * 下榜后点过「都看过了」的不再提；回到榜上要提一次「回到榜上」，看过后再下榜照常提醒。 */
export function changesOf(snap: WatchSnap, board: Pick<HotBoard, Tab>): Change[] | null {
  const rows = board[snap.tab].rows;
  const index = rows.findIndex((row) => row.href === snap.href);
  if (index < 0) return snap.gone ? [] : null;
  if (snap.gone) return [{ kind: "back" }];
  const row = rows[index]!;
  const out: Change[] = [];
  if (snap.rank !== index + 1) out.push({ kind: "rank", from: snap.rank, to: index + 1 });
  if (snap.score !== row.score) out.push({ kind: "score", from: snap.score, to: row.score });
  if (snap.next !== nextOf(row)) out.push({ kind: "next", next: row.next });
  if (snap.related !== (row.related ?? "") && row.related) out.push({ kind: "related", text: row.related });
  return out;
}
