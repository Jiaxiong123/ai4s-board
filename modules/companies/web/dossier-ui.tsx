import type { ReactNode } from "react";
import { IntentLink } from "@aihot/web/components/ui/IntentLink";
import { pad, rankColor } from "@aihot/web/features/hot/Events";
import type { HotFact, Standing, YearCount } from "../hot.ts";
import type { DrugPeer } from "../peers.ts";

/** 档案页和热点榜用同一套样子：卡片、等宽的名次、右下角的大评分。 */
const PILL = "inline-flex h-[22px] shrink-0 items-center gap-0.5 whitespace-nowrap rounded-full px-2 text-ui-caption-md font-medium tabular-nums";
const BOARD: Record<Standing["board"], string> = { drugs: "药物榜", models: "模型榜", papers: "论文榜" };
const TAB: Record<Standing["board"], string> = { drugs: "drugs", models: "models", papers: "papers" };

/** 原文的图垫白底才看得清，图注留在卡片底色上，深色模式也读得到。 */
export const FIGURE = "overflow-hidden rounded-panel bg-surface-2 p-2 ring-1 ring-inset ring-line-soft [&_img]:rounded-control [&_img]:bg-white [&_img]:p-1.5";

/** 左边正文，右边在榜上的位置、同方向的条目和原文；宽屏时右栏跟着滚。 */
export function DossierLayout({ main, side }: { main: ReactNode; side: ReactNode }) {
  return (
    <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_19rem] lg:gap-5 xl:grid-cols-[minmax(0,1fr)_21rem]">
      <div className="min-w-0 space-y-4 lg:space-y-5">{main}</div>
      <aside className="min-w-0 space-y-4 lg:sticky lg:top-6 lg:self-start">{side}</aside>
    </div>
  );
}

/** 「被引用 39 + 增速 22 + 收藏 28」拆成一段段。 */
export function scoreParts(note: string): Array<{ label: string; points: number }> {
  return note.split(" + ").flatMap((part) => {
    const match = /^(.*\S)\s+(\d+)$/.exec(part.trim());
    return match ? [{ label: match[1]!, points: Number(match[2]) }] : [];
  });
}

function Move({ standing }: { standing: Standing }) {
  const { move, since } = standing;
  if (move === undefined || move === 0) return null;
  if (move === "new") return <span className={`${PILL} bg-accent-soft text-accent`} title={`${since?.slice(5) ?? ""} 时还不在前 30`}>新上榜</span>;
  return <span className={`${PILL} ${move > 0 ? "bg-hot-soft text-hot" : "bg-well text-ink-4"}`} title={`比 ${since?.slice(5) ?? ""} ${move > 0 ? "前进" : "后退"} ${Math.abs(move)} 位`}>{move > 0 ? "↑" : "↓"} {Math.abs(move)}</span>;
}

/** 近五年每年被引用的小柱子，和榜单卡片上的一样。 */
export function Spark({ trend, className = "h-10" }: { trend?: YearCount[]; className?: string }) {
  const top = Math.max(0, ...(trend ?? []).map((item) => Math.max(item.count, item.projected ?? 0)));
  if (!trend?.length || !top) return null;
  return (
    <span role="img" aria-label={`每年被引用：${trend.map((item) => `${item.year} 年 ${item.count} 次`).join("，")}`} className={`inline-flex shrink-0 items-end gap-[3px] ${className}`}>
      {trend.map((item) => (
        <span key={item.year} className="relative flex h-full w-[7px] items-end">
          {item.projected !== undefined && <span className="absolute bottom-0 w-full rounded-mark bg-accent/30" style={{ height: `${Math.max(8, (item.projected / top) * 100)}%` }} />}
          <span className="relative w-full rounded-mark bg-accent" style={{ height: `${Math.max(8, (item.count / top) * 100)}%` }} />
        </span>
      ))}
    </span>
  );
}

/** 顶上的主卡：名次和方向、标题、一句话、事实，右边原图，右下角评分。 */
export function Hero({ standing, kicker, title, original, intro, facts, media }: {
  standing: Standing | null;
  kicker?: string;
  title: string;
  original?: string;
  intro?: string | null;
  facts: HotFact[];
  media?: ReactNode;
}) {
  const rank = standing?.rank ?? null;
  return (
    <section className="card relative flex flex-col overflow-hidden p-5 sm:p-6">
      <div className="flex flex-wrap items-center gap-2.5">
        {standing && rank !== null && <span className={`mono text-ui-caption font-bold tracking-[0.16em] ${rankColor(rank)}`}>NO.{pad(rank)}</span>}
        {standing?.fresh && <span className={`${PILL} bg-accent-soft text-accent`}>近 90 天新发表</span>}
        {standing && <span className="text-ui-caption text-ink-4">{BOARD[standing.board]} · {standing.direction}</span>}
        {standing && <Move standing={standing} />}
      </div>
      <div className={`mt-4 grid gap-5 ${media ? "xl:grid-cols-[minmax(0,1fr)_minmax(0,0.72fr)] xl:gap-7" : ""}`}>
        <div className="min-w-0">
          <h1 data-page-title className="text-ui-heading-plus font-bold leading-[1.4] tracking-[-0.01em] text-ink sm:text-ui-heading-lg-md lg:text-ui-title-1 lg:leading-[1.38]">{title}</h1>
          {original && <p className="mt-1 text-ui-label text-ink-4">{original}</p>}
          {kicker && <p className="mt-1.5 text-ui-label text-ink-4">{kicker}</p>}
          {intro && <p className="mt-3 text-ui-body-sm leading-[1.75] text-ink-3">{intro}</p>}
        </div>
        {media}
      </div>
      {facts.length > 0 && (
        <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-line-soft pt-4 sm:grid-cols-4">
          {facts.map((fact) => (
            <div key={fact.label} className="min-w-0">
              <dt className="text-ui-caption text-ink-4">{fact.label}</dt>
              <dd className="num break-words text-ui-body-sm font-semibold text-ink">{fact.value}</dd>
              {fact.note && <dd className="break-words text-ui-caption text-ink-4">{fact.note}</dd>}
            </div>
          ))}
        </dl>
      )}
      {standing && (
        <div className="mt-auto flex items-end justify-between gap-5 pt-5">
          <p className="min-w-0 text-ui-caption text-ink-4">评分：<span className="num">{standing.scoreNote || "还没有可算的数"}</span></p>
          <div className="flex shrink-0 items-end gap-5">
            <Spark trend={standing.trend} />
            <span className="text-right">
              <span className="mono block text-ui-display-1 font-semibold leading-none tracking-[-0.03em] text-ink">{standing.score}</span>
              <span className="mt-1 block text-ui-caption-md text-ink-4">评分</span>
            </span>
          </div>
        </div>
      )}
    </section>
  );
}

/** 正文的一块：和榜单下面的「哪个方向最热」一样的卡片。 */
export function Tile({ title, note, wide = false, children }: { title: string; note?: ReactNode; wide?: boolean; children: ReactNode }) {
  return (
    <section className={`card min-w-0 px-5 py-4 ${wide ? "md:col-span-2" : ""}`}>
      <h2 className="text-ui-body font-semibold text-ink">{title}</h2>
      {note && <p className="mt-0.5 text-ui-caption text-ink-4">{note}</p>}
      <div className="mt-2.5 text-ui-body-sm leading-[1.8] text-ink-2">{children}</div>
    </section>
  );
}

/** 几块短的并排放，长的占满一行。 */
export function Tiles({ children }: { children: ReactNode }) {
  return <div className="grid gap-4 md:grid-cols-2 lg:gap-5">{children}</div>;
}

/** 右栏第一块：第几名、分从哪来。 */
export function StandingCard({ standing }: { standing: Standing }) {
  const parts = scoreParts(standing.scoreNote);
  const total = parts.reduce((sum, part) => sum + part.points, 0) || 1;
  const tones = ["bg-accent", "bg-accent/60", "bg-accent/35", "bg-ink-4"];
  return (
    <section className="card px-5 py-4">
      <h2 className="text-ui-body font-semibold text-ink">在榜上</h2>
      <div className="mt-2 flex items-baseline gap-2">
        {standing.fresh
          ? <span className="mono text-ui-heading font-semibold text-ink">#{standing.fresh.rank}<span className="ml-1 text-ui-label font-normal text-ink-4">/ {standing.fresh.total} 篇新发表</span></span>
          : standing.rank !== null && <span className={`mono text-ui-heading font-semibold ${rankColor(standing.rank)}`}>NO.{pad(standing.rank)}<span className="ml-1 text-ui-label font-normal text-ink-4">/ {standing.total} · {BOARD[standing.board]}</span></span>}
        <span className="ml-auto"><Move standing={standing} /></span>
      </div>
      {standing.fresh && <p className="mt-1 text-ui-caption text-ink-4">{standing.fresh.why}</p>}
      {parts.length > 0 && (
        <>
          <div className="mt-3 flex h-2.5 overflow-hidden rounded-full bg-well" role="img" aria-label={`评分 ${standing.score}：${standing.scoreNote}`}>
            {parts.map((part, index) => <span key={part.label} className={`h-full ${tones[index % tones.length]}`} style={{ width: `${(part.points / Math.max(100, total)) * 100}%` }} />)}
          </div>
          <ul className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-ui-caption text-ink-3">
            {parts.map((part, index) => (
              <li key={part.label} className="flex items-center gap-1.5">
                <span className={`size-2 shrink-0 rounded-full ${tones[index % tones.length]}`} />
                <span className="truncate">{part.label}</span>
                <span className="num ml-auto font-semibold text-ink">{part.points}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

/** 右栏：同一个方向分最高的几条，点进去看。 */
export function Peers({ standing }: { standing: Standing }) {
  if (!standing.peers.length) return null;
  return (
    <section className="card overflow-hidden">
      <div className="flex items-baseline justify-between gap-2 px-5 pb-1 pt-4">
        <h2 className="text-ui-body font-semibold text-ink">同方向 · {standing.direction}</h2>
        <IntentLink to={`/hot?tab=${TAB[standing.board]}&dir=${encodeURIComponent(standing.direction)}`} className="shrink-0 text-ui-caption text-accent hover:underline">看全部</IntentLink>
      </div>
      <ol className="divide-y divide-line-soft">
        {standing.peers.map((peer) => (
          <li key={peer.href} className="group relative grid grid-cols-[2.25rem_minmax(0,1fr)_auto] items-center gap-2 px-5 py-2.5 transition-colors hover:bg-bg-sunk/70 dark:hover:bg-bg-muted/40">
            <span className={`mono text-ui-label font-semibold ${rankColor(peer.rank)}`}>{pad(peer.rank)}</span>
            <span className="min-w-0">
              <IntentLink to={peer.href} className="block truncate text-ui-label font-semibold text-ink transition-colors after:absolute after:inset-0 after:content-[''] group-hover:text-accent">{peer.name}</IntentLink>
              <span className="block truncate text-ui-caption text-ink-4">{peer.kicker}</span>
            </span>
            <span className="mono text-ui-body-sm font-semibold text-ink-3">{peer.score}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** 右栏：同公司的其他药、同适应症同期别的竞品。疗效是解读里写的，没写就不列。 */
export function DrugList({ title, note, items }: { title: string; note?: string; items: DrugPeer[] }) {
  if (!items.length) return null;
  return (
    <section className="card overflow-hidden">
      <div className="px-5 pb-1 pt-4">
        <h2 className="text-ui-body font-semibold text-ink">{title}</h2>
        {note && <p className="mt-0.5 text-ui-caption text-ink-4">{note}</p>}
      </div>
      <ol className="divide-y divide-line-soft">
        {items.map((item) => (
          <li key={item.href} className="group relative px-5 py-2.5 transition-colors hover:bg-bg-sunk/70 dark:hover:bg-bg-muted/40">
            <div className="flex items-baseline justify-between gap-2">
              <IntentLink to={item.href} className="min-w-0 truncate text-ui-label font-semibold text-ink transition-colors after:absolute after:inset-0 after:content-[''] group-hover:text-accent">{item.name}</IntentLink>
              {item.phase > 0 && <span className="mono shrink-0 text-ui-caption text-ink-4">{item.phase} 期</span>}
            </div>
            <span className="block truncate text-ui-caption text-ink-4">{[item.company, item.condition].filter(Boolean).join(" · ")}</span>
            {item.effect && <span className="num mt-0.5 block truncate text-ui-caption font-semibold text-accent-ink">{item.effect}</span>}
          </li>
        ))}
      </ol>
    </section>
  );
}

/** 右栏最后：原文、登记、代码的链接。多的收起来，右栏不至于比正文还长。 */
const SOURCES_SHOWN = 6;

export function Sources({ links }: { links: Array<{ href: string; label: string }> }) {
  if (!links.length) return null;
  const item = (link: { href: string; label: string }) => (
    <li key={link.href} className="min-w-0 break-words text-ui-label leading-[1.6]">
      <a href={link.href} target="_blank" rel="noreferrer" className="text-ink-2 underline decoration-line underline-offset-2 hover:text-accent">{link.label}</a>
    </li>
  );
  return (
    <section className="card px-5 py-4">
      <h2 className="text-ui-body font-semibold text-ink">原文</h2>
      <ul className="mt-2 space-y-1.5">{links.slice(0, SOURCES_SHOWN).map(item)}</ul>
      {links.length > SOURCES_SHOWN && (
        <details className="mt-2">
          <summary className="cursor-pointer text-ui-caption font-medium text-accent">另外 {links.length - SOURCES_SHOWN} 条</summary>
          <ul className="mt-1.5 space-y-1.5">{links.slice(SOURCES_SHOWN).map(item)}</ul>
        </details>
      )}
    </section>
  );
}
