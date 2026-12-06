// 热点榜上的「关注」：记在这台浏览器里。下次打开，页面顶上列出关注的条目哪里变了。
import type { HotBoard, HotRow } from "@aihot/companies/hot";
import { IconBookmark, IconClose } from "../../components/icons";
import { IntentLink } from "../../components/ui/IntentLink";
import { createLocalStore } from "../../lib/local-state";
import { useT } from "../../lib/i18n";
import { changesOf, parseWatch, snapOf, type Change, type Tab, type WatchSnap } from "./watch-state.ts";

export type { Tab };

const store = createLocalStore<WatchSnap[]>("ai4s-hot-watch", parseWatch, []);

export function WatchButton({ row, rank, tab }: { row: HotRow; rank: number; tab: Tab }) {
  const t = useT();
  const list = store.use();
  const on = list.some((item) => item.href === row.href);
  const label = on ? t("取消关注", "Unfollow") : t("关注，变了在页面顶上提醒", "Follow; changes show at the top");
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={label}
      title={label}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        const fresh = store.fresh().filter((item) => item.href !== row.href);
        store.save(on ? fresh : [...fresh, snapOf(row, rank, tab)]);
      }}
      className={`relative z-10 inline-flex shrink-0 items-center justify-center rounded-control p-1 press ${on ? "text-accent" : "text-ink-4 hover:bg-bg-sunk hover:text-ink-2"}`}
    >
      <IconBookmark size={16} filled={on} />
    </button>
  );
}

/** 页面顶上：关注的条目里变了的列出来，没变的只写个数。点「都看过了」就以现在为准。 */
export function WatchChanges({ board }: { board: Pick<HotBoard, Tab> }) {
  const t = useT();
  const list = store.use();
  if (!list.length) return null;
  const rows = list.map((snap) => ({ snap, changes: changesOf(snap, board) }));
  const changed = rows.filter((item) => item.changes === null || item.changes.length > 0);
  const quiet = rows.length - changed.length;
  const acknowledge = () => store.save(store.fresh().map((snap) => {
    const rows = board[snap.tab].rows;
    // 确实下榜的记成 gone，以后不再提醒；回到榜上的照现在重记，gone 就没了。
    const index = rows.findIndex((row) => row.href === snap.href);
    return index < 0 ? { ...snap, gone: true } : snapOf(rows[index]!, index + 1, snap.tab);
  }));
  const describe = (change: Change) => {
    if (change.kind === "rank" || change.kind === "score") {
      return change.kind === "rank" ? t(`名次 ${change.from} → ${change.to}`, `rank ${change.from} → ${change.to}`) : t(`评分 ${change.from} → ${change.to}`, `score ${change.from} → ${change.to}`);
    }
    if (change.kind === "related") return change.text;
    if (change.kind === "back") return t("回到榜上了", "back on the list");
    const next = change.next;
    return next ? t(`看点：${next.date} ${next.label}，${next.note}`, `next: ${next.date} ${next.label}, ${next.note}`) : t("没有在跑的试验了", "no trials running");
  };
  const remove = (href: string) => store.save(store.fresh().filter((item) => item.href !== href));
  // 都没变就不占地方。
  if (!changed.length) return null;
  return (
    <section aria-label={t("你关注的", "Following")} className="card mb-4 px-5 py-3.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-ui-caption font-semibold tracking-[0.08em] text-accent">{t(`你关注的有 ${changed.length} 条变了`, `${changed.length} followed items changed`)}</h2>
        <button type="button" onClick={acknowledge} className="text-ui-caption-md text-accent hover:underline">{t("都看过了", "Mark all seen")}</button>
      </div>
      <ul className="mt-2 space-y-1.5">
        {changed.map(({ snap, changes }) => (
          <li key={snap.href} className="flex items-start gap-2 text-ui-label leading-[1.6]">
            <span className="min-w-0 flex-1">
              <IntentLink to={snap.href} className="font-semibold text-ink hover:text-accent">{snap.name}</IntentLink>
              <span className="text-ink-3">{t("：", ": ")}{changes ? changes.map(describe).join(t("；", "; ")) : t("已经不在榜单的候选里了", "No longer on the list")}</span>
            </span>
            <button type="button" onClick={() => remove(snap.href)} aria-label={t(`取消关注 ${snap.name}`, `Unfollow ${snap.name}`)} title={t("取消关注", "Unfollow")} className="shrink-0 rounded-control p-0.5 text-ink-4 hover:bg-bg-sunk hover:text-ink-2">
              <IconClose size={14} />
            </button>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-ui-caption text-ink-4">
        {quiet > 0 && t(`另外 ${quiet} 条没变。`, `${quiet} more unchanged. `)}
        {t("关注记在这台浏览器里，换浏览器或清掉网站数据就没了。", "Follows are kept in this browser only.")}
      </p>
    </section>
  );
}
