import { useState } from "react";
import { useSearchParams } from "react-router";
import type { CandidateView, Catalyst, EffectCompare, HotFact, HotList, HotRow, YearCount } from "@aihot/companies/hot";
import { IntentLink } from "../../components/ui/IntentLink";
import { useT } from "../../lib/i18n";
import { pad, rankColor } from "./Events";
import { WatchButton, type Tab } from "./Watch";

/** 不筛选时显示几条，和 hot.ts 的 SHOW 一样。 */
const SHOW = 30;
const day = (date?: string) => date?.slice(5) ?? "";
const PILL = "inline-flex h-[22px] shrink-0 items-center gap-0.5 whitespace-nowrap rounded-full px-2 text-ui-caption-md font-medium tabular-nums";

/** 标题撑满整张卡，点卡片任何地方都打开档案。 */
function Title({ row, className }: { row: HotRow; className: string }) {
  const cover = `transition-colors after:absolute after:inset-0 after:content-[''] ${className}`;
  if (!row.href) return <span className={className}>{row.name}</span>;
  if (/^https?:/.test(row.href)) return <a href={row.href} target="_blank" rel="noreferrer" className={cover}>{row.name}</a>;
  return <IntentLink to={row.href} className={cover}>{row.name}</IntentLink>;
}

/** 名次和一周内最早那次比，样子和「动态」的涨跌一样：↑ 热色，↓ 灰色，新进前 30 标「新上榜」，没变不标。 */
function Move({ row, since }: { row: HotRow; since?: string }) {
  const t = useT();
  if (row.move === undefined || row.move === 0) return null;
  if (row.move === "new") return <span className={`${PILL} bg-accent-soft text-accent`} title={t(`${day(since)} 时还不在前 ${SHOW}`, `Not in the top ${SHOW} on ${day(since)}`)}>{t("新上榜", "New")}</span>;
  const up = row.move > 0;
  const steps = Math.abs(row.move);
  return (
    <span className={`${PILL} ${up ? "bg-hot-soft text-hot" : "bg-well text-ink-4"}`} title={t(`比 ${day(since)} ${up ? "前进" : "后退"} ${steps} 位`, `${up ? "Up" : "Down"} ${steps} since ${day(since)}`)}>
      {up ? "↑" : "↓"} {steps}
    </span>
  );
}

/** 本机关注词对上了就标出来。 */
function Mine({ row }: { row: HotRow }) {
  const t = useT();
  if (!row.mine?.length) return null;
  return <span className={`${PILL} bg-accent-softer text-accent-ink`} title={row.mine.join(t("、", ", "))}>{t("和我有关", "Mine")}</span>;
}

function Score({ row, large = false }: { row: HotRow; large?: boolean }) {
  const t = useT();
  return (
    <span className="shrink-0 text-right" title={t(`评分：${row.scoreNote}`, `Score: ${row.scoreNote}`)}>
      <span className={`mono block font-semibold leading-none tracking-[-0.02em] text-ink ${large ? "text-ui-display-1 tracking-[-0.03em]" : "text-ui-heading"}`}>{row.score}</span>
      <span className="mt-1 block text-ui-caption-md text-ink-4">{t("评分", "Score")}</span>
    </span>
  );
}

/** 近五年每年被引用的小柱子；今年没过完，深色是到今天的数，淡色是按天数折算的全年。 */
function Trend({ trend, className = "h-7" }: { trend?: YearCount[]; className?: string }) {
  const t = useT();
  const top = Math.max(0, ...(trend ?? []).map((item) => Math.max(item.count, item.projected ?? 0)));
  if (!trend?.length || !top) return null;
  const label = trend.map((item) => item.projected
    ? t(`${item.year} 年至今 ${item.count} 次（全年约 ${item.projected}）`, `${item.year} so far: ${item.count} (about ${item.projected} for the year)`)
    : t(`${item.year} 年 ${item.count} 次`, `${item.year}: ${item.count}`)).join(t("，", ", "));
  return (
    <span role="img" aria-label={t(`每年被引用：${label}`, `Citations per year: ${label}`)} title={label} className={`inline-flex shrink-0 items-end gap-[3px] ${className}`}>
      {trend.map((item) => (
        <span key={item.year} className="relative flex h-full w-[7px] items-end">
          {item.projected !== undefined && <span className="absolute bottom-0 w-full rounded-mark bg-accent/30" style={{ height: `${Math.max(8, (item.projected / top) * 100)}%` }} />}
          <span className="relative w-full rounded-mark bg-accent" style={{ height: `${Math.max(8, (item.count / top) * 100)}%` }} />
        </span>
      ))}
    </span>
  );
}

function Facts({ facts, className }: { facts: HotFact[]; className: string }) {
  return (
    <dl className={className}>
      {facts.map((fact) => (
        <div key={fact.label} className="min-w-0">
          <dt className="text-ui-caption text-ink-4">{fact.label}</dt>
          <dd className="num break-words text-ui-body-sm font-semibold text-ink">{fact.value}</dd>
          {fact.note && <dd className="break-words text-ui-caption text-ink-4">{fact.note}</dd>}
        </div>
      ))}
    </dl>
  );
}

/** 一行里放得下的事实：「今年被引用 12,581 次 · 使用热度 14,969 收藏」。 */
function FactLine({ facts }: { facts: HotFact[] }) {
  return (
    <>
      {facts.map((fact, index) => (
        // 分隔点跟在前一项后面：换行时点留在上一行末尾，不会落到下一行开头。
        <span key={fact.label} className="whitespace-nowrap">
          {fact.label} <span className="num font-semibold text-ink-3">{fact.value}</span>
          {index < facts.length - 1 && <span className="mx-1.5 text-line-strong">·</span>}
        </span>
      ))}
    </>
  );
}

/** 站在谁的肩膀上，和另外两张榜的引用关系。 */
function Links({ row }: { row: HotRow }) {
  const t = useT();
  if (!row.basis.length && !row.related) return null;
  return (
    <p className="text-ui-caption-lg leading-[1.7] text-ink-4">
      {row.basis.length > 0 && <span>{t("站在谁的肩膀上：", "Builds on: ")}<span className="text-ink-3">{row.basis.join(t("、", ", "))}</span></span>}
      {row.basis.length > 0 && row.related && <span className="mx-1.5 text-line-strong">·</span>}
      {row.related}
    </p>
  );
}

const KIND_TONE: Record<Catalyst["kind"], string> = { awaiting: "bg-hot-soft text-hot", overdue: "bg-amber-soft text-amber-ink", upcoming: "bg-well text-ink-3" };

function KindChip({ next }: { next: Catalyst }) {
  const t = useT();
  const text = { awaiting: t("该出了", "Due"), overdue: t("推迟了？", "Late?"), upcoming: t("预计", "Expected") }[next.kind];
  return <span className={`${PILL} ${KIND_TONE[next.kind]}`} title={next.note}>{text}</span>;
}

/** 药的下一个看点，一行：日子、哪个试验、处在什么状态。 */
function Next({ row }: { row: HotRow }) {
  const t = useT();
  if (!row.next) return null;
  return (
    <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-ui-caption-lg text-ink-3">
      <span className="font-semibold text-accent">{t("下一个看点", "Next")}</span>
      <span className="num font-semibold text-ink-2">{row.next.date}</span>
      <span>{row.next.label}</span>
      <KindChip next={row.next} />
    </p>
  );
}

/** 原文的图，白底放大看得清。加载失败就不占地方，包括 React 接上页面之前就已经失败的。 */
function Cover({ src }: { src?: string }) {
  const [ok, setOk] = useState(true);
  if (!src || !ok) return null;
  return (
    <div className="order-first overflow-hidden rounded-panel bg-white p-2 ring-1 ring-inset ring-line-soft xl:order-none">
      <img
        src={src}
        alt=""
        loading="eager"
        decoding="async"
        onError={() => setOk(false)}
        ref={(img) => { if (img?.complete && !img.naturalWidth) setOk(false); }}
        className="aspect-[16/10] size-full object-contain"
      />
    </div>
  );
}

/** 没有原图的药：用药组和对照组的疗效各一根横条，长度按数字大小，旁边写原话。 */
function EffectBars({ compare }: { compare: EffectCompare }) {
  const t = useT();
  const top = Math.max(compare.drug.value, compare.control.value) || 1;
  const bars = [
    { ...compare.drug, tone: "bg-accent" },
    { ...compare.control, tone: "bg-ink-4" },
  ];
  return (
    <figure className="order-first flex flex-col justify-center rounded-panel bg-accent-softer p-4 ring-1 ring-inset ring-line-soft xl:order-none dark:bg-accent-soft" aria-label={t("疗效对比", "Effect compared")}>
      <figcaption className="text-ui-caption-md font-semibold text-ink-3">{t("疗效对比", "Effect compared")}</figcaption>
      <div className="mt-3 space-y-3">
        {bars.map((bar) => (
          <div key={bar.label} title={`${bar.label} ${bar.text}`}>
            <div className="flex items-baseline justify-between gap-3 text-ui-label">
              <span className="truncate text-ink-2">{bar.label}</span>
              <span className="num shrink-0 font-semibold text-ink">{bar.text}</span>
            </div>
            <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-surface">
              <div className={`h-full rounded-full ${bar.tone}`} style={{ width: `${Math.max(3, (bar.value / top) * 100)}%` }} />
            </div>
          </div>
        ))}
      </div>
      <p className="mt-3 text-ui-caption text-ink-4">{t("条的长短只比数字大小，涨跌看右边的原话。", "Bar length compares the numbers only; read the text for direction.")}</p>
    </figure>
  );
}

/** 名次、涨跌、和我有关，右边是关注。 */
function Head({ row, rank, since, tab }: { row: HotRow; rank: number; since?: string; tab: Tab }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className={`mono text-ui-caption font-bold tracking-[0.16em] ${rankColor(rank)}`}>NO.{pad(rank)}</span>
      <Mine row={row} />
      <span className="ml-auto flex items-center gap-1.5">
        <Move row={row} since={since} />
        <WatchButton row={row} rank={rank} tab={tab} />
      </span>
    </div>
  );
}

/** 第一名：大卡片，配原图或疗效对比图。 */
function Lead({ row, rank, since, tab }: { row: HotRow; rank: number; since?: string; tab: Tab }) {
  const t = useT();
  const side = !!row.image || !!row.compare;
  return (
    <article className="card card-hover group relative flex flex-col overflow-hidden p-5 sm:p-6">
      <Head row={row} rank={rank} since={since} tab={tab} />
      <div className={`mt-4 grid gap-5 ${side ? "xl:grid-cols-[minmax(0,1fr)_minmax(0,0.72fr)] xl:gap-7" : ""}`}>
        <div className="min-w-0">
          <h2 className="text-ui-heading-plus font-bold leading-[1.4] tracking-[-0.01em] text-ink sm:text-ui-heading-lg-md lg:text-ui-title-1 lg:leading-[1.38]">
            <Title row={row} className="group-hover:text-accent" />
          </h2>
          {row.kicker && <p className="mt-1.5 text-ui-label text-ink-4">{row.kicker}</p>}
          {row.summary && <p className="mt-3 line-clamp-4 text-ui-body-sm leading-[1.75] text-ink-3">{row.summary}</p>}
        </div>
        {row.image ? <Cover src={row.image} /> : row.compare && <EffectBars compare={row.compare} />}
      </div>
      <Facts facts={row.facts} className="mt-5 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4" />
      <div className="mt-auto flex flex-wrap items-end gap-x-6 gap-y-4 pt-5">
        <div className="min-w-0 flex-[1_1_18rem] space-y-1.5">
          <Next row={row} />
          <Links row={row} />
          <p className="text-ui-caption text-ink-4">{t("评分：", "Score: ")}<span className="num">{row.scoreNote}</span></p>
        </div>
        <div className="flex w-full shrink-0 items-end justify-between gap-5 sm:ml-auto sm:w-auto sm:justify-end">
          <Trend trend={row.trend} className="h-10" />
          <Score row={row} large />
        </div>
      </div>
    </article>
  );
}

/** 第二、三名：同样的卡片，小一号，不配图。 */
function Runner({ row, rank, since, tab }: { row: HotRow; rank: number; since?: string; tab: Tab }) {
  return (
    <article className="card card-hover group relative flex flex-col px-5 py-4">
      <Head row={row} rank={rank} since={since} tab={tab} />
      <h2 className="mt-2.5 line-clamp-2 text-ui-body-lg font-[650] leading-[1.5] text-ink">
        <Title row={row} className="group-hover:text-accent" />
      </h2>
      {row.kicker && <p className="mt-1 line-clamp-1 text-ui-label text-ink-4">{row.kicker}</p>}
      {row.summary && <p className="mt-1.5 line-clamp-2 text-ui-label leading-[1.7] text-ink-3 lg:line-clamp-1">{row.summary}</p>}
      <div className="mt-auto flex flex-wrap items-end justify-between gap-x-4 gap-y-2 pt-3">
        <div className="min-w-0 space-y-1">
          <p className="text-ui-caption text-ink-4"><FactLine facts={row.facts.slice(0, 2)} /></p>
          <Next row={row} />
        </div>
        <div className="ml-auto flex items-end gap-3">
          <Trend trend={row.trend} />
          <Score row={row} />
        </div>
      </div>
    </article>
  );
}

/** 第 4 名以后：一行一条，和「动态」的行一样，右边是走势、评分和涨跌。 */
function Row({ row, rank, since, tab }: { row: HotRow; rank: number; since?: string; tab: Tab }) {
  const t = useT();
  return (
    <li className="group relative grid grid-cols-[30px_minmax(0,1fr)_auto] items-start gap-x-3 px-4 py-3 transition-colors hover:bg-bg-sunk/70 sm:px-5 wide:grid-cols-[44px_minmax(0,1fr)_auto_76px_32px] wide:items-center wide:gap-x-6 wide:px-6 wide:py-3.5 dark:hover:bg-bg-muted/40">
      <span className={`mono text-ui-body-lg font-semibold leading-[24px] wide:text-ui-subheading-sm ${rankColor(rank)}`} aria-label={t(`第 ${rank} 位`, `No. ${rank}`)}>{pad(rank)}</span>
      <div className="min-w-0">
        <h3 className="text-ui-body font-[650] leading-[1.55] text-ink">
          <Title row={row} className="group-hover:text-accent" />
          {row.mine?.length ? <span className="ml-2 inline-flex translate-y-[-2px] align-middle"><Mine row={row} /></span> : null}
        </h3>
        <p className="mt-0.5 line-clamp-2 text-ui-label leading-[1.65] text-ink-4 wide:line-clamp-1">
          {row.kicker}
          {row.kicker && row.facts.length > 0 && <span className="mx-1.5 text-line-strong">·</span>}{" "}
          <FactLine facts={row.facts.slice(0, 2)} />
        </p>
        {row.next && <div className="mt-1"><Next row={row} /></div>}
        <div className="mt-2 flex items-center gap-2.5 wide:hidden">
          <Trend trend={row.trend} className="h-5" />
          <span className="ml-auto flex items-center gap-2">
            <span className="mono text-ui-subheading-sm font-semibold leading-none text-ink" title={t(`评分：${row.scoreNote}`, `Score: ${row.scoreNote}`)}>{row.score}</span>
            <Move row={row} since={since} />
          </span>
        </div>
      </div>
      <span className="wide:hidden"><WatchButton row={row} rank={rank} tab={tab} /></span>
      <span className="hidden wide:block"><Trend trend={row.trend} /></span>
      <div className="hidden flex-col items-end gap-1 wide:flex">
        <span className="mono text-ui-heading font-semibold leading-none tracking-[-0.02em] text-ink" title={t(`评分：${row.scoreNote}`, `Score: ${row.scoreNote}`)}>{row.score}</span>
        <Move row={row} since={since} />
      </div>
      <span className="hidden wide:block"><WatchButton row={row} rank={rank} tab={tab} /></span>
    </li>
  );
}

/** 列表上面：方向一个个排开，点一下只看这个方向；最右是「和我有关」。 */
function Filters({ list, focus, mineOnly, mineCount, set, clear }: { list: HotList; focus: string | null; mineOnly: boolean; mineCount: number; set: (key: string, value: string | null) => void; clear: () => void }) {
  const t = useT();
  const chip = (on: boolean) => `shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-ui-label transition-colors ${on ? "bg-ink font-semibold text-bg" : "bg-well text-ink-3 hover:text-ink"}`;
  if (list.directions.length < 2 && !mineCount) return null;
  return (
    <div className="mb-4 flex items-center gap-2 overflow-x-auto pb-1" aria-label={t("按方向看", "By direction")}>
      <button type="button" aria-pressed={!focus && !mineOnly} onClick={clear} className={chip(!focus && !mineOnly)}>{t("全部", "All")}</button>
      {list.directions.length > 1 && list.directions.map((item) => (
        <button key={item.name} type="button" aria-pressed={focus === item.name} onClick={() => set("dir", focus === item.name ? null : item.name)} className={chip(focus === item.name)} title={t(`${item.count} 条，分最高的 5 条合计 ${item.score} 分`, `${item.count} items; top 5 add up to ${item.score}`)}>
          {item.name}<span className="num ml-1 opacity-60">{item.count}</span>
        </button>
      ))}
      {mineCount > 0 && (
        <button type="button" aria-pressed={mineOnly} onClick={() => set("mine", mineOnly ? null : "1")} className={`ml-auto ${chip(mineOnly)}`}>
          {t(`和我有关 ${mineCount}`, `Mine ${mineCount}`)}
        </button>
      )}
    </div>
  );
}

/** 各方向的热度：每个方向分最高的 5 条相加。单色横条，长度就是热度；右边是一周来的变化。 */
function Directions({ list }: { list: HotList }) {
  const t = useT();
  const top = list.directions[0]?.score ?? 0;
  if (list.directions.length < 2 || !top) return null;
  const since = day(list.since);
  return (
    <section aria-label={t("哪个方向最热", "Hottest directions")} className="card px-5 py-4">
      <h2 className="text-ui-body font-semibold text-ink">{t("哪个方向最热", "Hottest directions")}</h2>
      <p className="mt-0.5 text-ui-caption text-ink-4">
        {t("每个方向分最高的 5 条相加，条目多的不占便宜。", "The top 5 scores in each direction added up.")}
        {since && t(`右边是比 ${since} 多了或少了几分。`, ` On the right: the change since ${since}.`)}
      </p>
      <ol className="mt-3 space-y-2">
        {list.directions.map((item) => (
          <li key={item.name} className="grid grid-cols-[minmax(0,6.5rem)_minmax(0,1fr)_auto] items-center gap-3 text-ui-label">
            <span className="truncate text-ink-2">{item.name}</span>
            <span className="h-2 min-w-0 overflow-hidden rounded-full bg-well">
              <span className="block h-full rounded-full bg-accent" style={{ width: `${Math.max(2, (item.score / top) * 100)}%` }} />
            </span>
            <span className="num w-[4.5rem] text-right text-ink-3">
              <span className="font-semibold text-ink">{item.score}</span>
              {item.change !== undefined && item.change !== 0 && <span className={`ml-1.5 ${item.change > 0 ? "text-hot" : "text-ink-4"}`}>{item.change > 0 ? "+" : "−"}{Math.abs(item.change)}</span>}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** 药物栏：已经该出结果却没在登记里见到的，和接下来 12 个月要出的。 */
function Calendar({ list }: { list: HotList }) {
  const t = useT();
  const items = list.upcoming ?? [];
  const due = items.filter((item) => item.kind !== "upcoming").reverse().slice(0, 5);
  const soon = items.filter((item) => item.kind === "upcoming").slice(0, 5);
  if (!due.length && !soon.length) return null;
  const column = (title: string, rows: typeof items) => rows.length > 0 && (
    <div className="min-w-0">
      <h3 className="text-ui-caption-md font-semibold text-ink-3">{title}</h3>
      <ol className="mt-1.5 space-y-1.5">
        {rows.map((item) => (
          <li key={`${item.href}-${item.nctId}`} className="grid grid-cols-[3.75rem_minmax(0,1fr)] gap-2 text-ui-label">
            <span className="num text-ink-4">{item.date}</span>
            <span className="min-w-0 truncate">
              <IntentLink to={item.href} className="font-semibold text-ink hover:text-accent">{item.name}</IntentLink>
              <span className="text-ink-4"> · {item.label}</span>
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
  return (
    <section aria-label={t("接下来要看的", "What to watch")} className="card px-5 py-4">
      <h2 className="text-ui-body font-semibold text-ink">{t("接下来要看的", "What to watch")}</h2>
      <p className="mt-0.5 text-ui-caption text-ink-4">{t("日子是药企在 ClinicalTrials.gov 上自己登记的，常常推迟。", "Dates are what sponsors registered on ClinicalTrials.gov and often slip.")}</p>
      <div className="mt-3 grid gap-4 sm:grid-cols-2">
        {column(t("该出结果了，登记里还没见到", "Due, no results registered yet"), due)}
        {column(t("接下来 12 个月预计出结果", "Expected in the next 12 months"), soon)}
      </div>
    </section>
  );
}

/** 模型栏最下面：还没上榜的新模型。点「加入榜单」就写进名单，下次更新时写中文解读；点「不要」以后不再列。 */
function Candidates({ items }: { items: CandidateView[] }) {
  const t = useT();
  const [done, setDone] = useState<Record<string, "add" | "reject" | "error" | "busy">>({});
  if (!items.length) return null;
  const decide = async (repo: string, action: "add" | "reject") => {
    setDone((old) => ({ ...old, [repo]: "busy" }));
    try {
      const res = await fetch("/api/ai4s-hot/candidates", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ repo, action }) });
      setDone((old) => ({ ...old, [repo]: res.ok ? action : "error" }));
    } catch {
      setDone((old) => ({ ...old, [repo]: "error" }));
    }
  };
  const button = "inline-flex min-h-9 items-center rounded-full px-3.5 text-ui-label font-medium transition-colors disabled:opacity-50 touch:min-h-11";
  return (
    <section aria-label={t("候选模型", "Candidate models")} className="card mt-6 px-5 py-4 lg:mt-7">
      <h2 className="text-ui-body font-semibold text-ink">{t("候选模型", "Candidate models")}</h2>
      <p className="mt-0.5 text-ui-caption text-ink-4">{t("榜上论文和近期新闻里提到、还不在名单里的模型。加入后，下次更新时写中文解读。", "Models mentioned by papers on the board or recent news that are not on the list yet.")}</p>
      <ol className="mt-3 divide-y divide-line-soft">
        {items.map((item) => {
          const state = done[item.repo];
          return (
            <li key={item.repo} className="grid gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-4">
              <div className="min-w-0">
                <h3 className="text-ui-body font-[650] text-ink">
                  {item.name}
                  <a href={item.href} target="_blank" rel="noreferrer" className="ml-2 text-ui-caption font-normal text-ink-4 underline decoration-line underline-offset-2">{item.repo}</a>
                </h3>
                <p className="mt-0.5 text-ui-label text-ink-3">{[item.org, item.field].filter(Boolean).join(" · ")}{item.does && <span className="text-ink-2"> · {item.does}</span>}</p>
                <p className="mt-0.5 text-ui-caption text-ink-4">
                  {item.why}
                  {item.buildsOn.length > 0 && t(` · 建在 ${item.buildsOn.join("、")} 之上`, ` · Builds on ${item.buildsOn.join(", ")}`)}
                </p>
              </div>
              <div className="flex items-center gap-2" aria-live="polite">
                {state === "add" ? <span className="text-ui-label text-accent">{t("已加入，下次更新时上榜", "Added; it joins at the next update")}</span>
                  : state === "reject" ? <span className="text-ui-label text-ink-4">{t("不再列出", "Won't be listed again")}</span>
                  : (
                    <>
                      {state === "error" && <span className="text-ui-caption text-hot">{t("没成功，再试一次", "Failed, try again")}</span>}
                      <button type="button" disabled={state === "busy"} onClick={() => decide(item.repo, "add")} className={`${button} bg-accent text-accent-contrast hover:opacity-90`}>{t("加入榜单", "Add")}</button>
                      <button type="button" disabled={state === "busy"} onClick={() => decide(item.repo, "reject")} className={`${button} bg-well text-ink-3 hover:text-ink`}>{t("不要", "Dismiss")}</button>
                    </>
                  )}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** 「近 90 天新发表」先显示几篇，其余收在「看全部」里。 */
const FRESH_SHOW = 10;

/** 论文栏：刚发表的论文还没有引用，单列一块，按新闻源报道、期刊和新近排。 */
function Fresh({ rows }: { rows: NonNullable<HotList["fresh"]> }) {
  const t = useT();
  if (!rows.length) return null;
  const item = (row: (typeof rows)[number]) => (
    <li key={row.href} className="group relative px-4 py-3 transition-colors hover:bg-bg-sunk/70 sm:px-5 dark:hover:bg-bg-muted/40">
      <h3 className="text-ui-body font-[650] leading-[1.55] text-ink"><Title row={row} className="group-hover:text-accent" /></h3>
      <p className="mt-0.5 text-ui-label leading-[1.65] text-ink-4">
        {row.kicker}<span className="mx-1.5 text-line-strong">·</span>{row.why}
      </p>
      {row.summary && <p className="mt-1 line-clamp-2 text-ui-label leading-[1.65] text-ink-3">{row.summary}</p>}
    </li>
  );
  const list = "card divide-y divide-line-soft overflow-hidden";
  return (
    <section aria-label={t("近 90 天新发表", "New in the last 90 days")} className="mt-6 lg:mt-7">
      <div className="mb-3 flex items-baseline justify-between gap-3 px-1">
        <h2 className="text-ui-body font-semibold text-ink">
          {t("近 90 天新发表 ", "New in the last 90 days ")}<span className="num font-normal text-ink-4">{rows.length}</span>
        </h2>
        <span className="hidden text-ui-caption text-ink-4 sm:block">{t("刚发表还没有引用：按新闻源报道、期刊和新近排", "Too new to be cited: ranked by news coverage, journal and recency")}</span>
      </div>
      <ol className={list}>{rows.slice(0, FRESH_SHOW).map(item)}</ol>
      {rows.length > FRESH_SHOW && (
        <details className="mt-2">
          <summary className="cursor-pointer px-1 text-ui-label font-medium text-accent">{t(`看全部 ${rows.length} 篇`, `Show all ${rows.length}`)}</summary>
          <ol className={`${list} mt-2`}>{rows.slice(FRESH_SHOW).map(item)}</ol>
        </details>
      )}
    </section>
  );
}

/** 药物、模型、论文三张榜，排版和「动态」一样：前三张卡片，其余一行一条。筛选后名次仍是总榜的名次。 */
export function Board({ list, tab }: { list: HotList; tab: Tab }) {
  const t = useT();
  // 筛选写在网址里，刷新、返回、收藏都还在。
  const [params, setParams] = useSearchParams();
  const focus = params.get("dir");
  const mineOnly = params.get("mine") === "1";
  const set = (key: string, value: string | null) => setParams((old) => {
    const next = new URLSearchParams(old);
    if (value) next.set(key, value);
    else next.delete(key);
    return next;
  }, { replace: true, preventScrollReset: true });
  // 两个参数一次清掉：连着调两次 setParams，第二次拿到的还是旧网址。
  const clear = () => setParams((old) => {
    const next = new URLSearchParams(old);
    next.delete("dir");
    next.delete("mine");
    return next;
  }, { replace: true, preventScrollReset: true });
  const ranked = list.rows.map((row, index) => ({ row, rank: index + 1 }));
  const mineCount = ranked.filter(({ row }) => row.mine).length;
  const filtered = !!focus || mineOnly;
  const shown = filtered ? ranked.filter(({ row }) => (!focus || row.direction === focus) && (!mineOnly || row.mine)) : ranked.slice(0, SHOW);
  const [lead, ...rest] = shown;
  const runners = rest.slice(0, 2);
  const others = rest.slice(2);
  const since = list.since;
  if (!list.rows.length) return <p className="card px-5 py-8 text-center text-ui-body-sm text-ink-3">{t("这一栏还在整理，明天再来看。", "This list is still being put together. Check back tomorrow.")}</p>;
  return (
    <>
      <Filters list={list} focus={focus} mineOnly={mineOnly} mineCount={mineCount} set={set} clear={clear} />
      {lead ? (
        <section aria-label={t("前三", "Top 3")} className="grid grid-cols-1 gap-3 lg:grid-cols-12 lg:gap-4">
          <div className="grid grid-cols-1 lg:col-span-7 lg:row-span-2 xl:col-span-8"><Lead row={lead.row} rank={lead.rank} since={since} tab={tab} /></div>
          {runners.map(({ row, rank }) => <div key={`${row.href}-${row.name}`} className="grid grid-cols-1 lg:col-span-5 xl:col-span-4"><Runner row={row} rank={rank} since={since} tab={tab} /></div>)}
        </section>
      ) : <p className="card px-5 py-8 text-center text-ui-body-sm text-ink-3">{t("没有符合的条目。", "Nothing matches.")}</p>}
      {!filtered && <Fresh rows={list.fresh ?? []} />}
      {others.length > 0 && (
        <section aria-label={t("其余", "The rest")} className="mt-6 lg:mt-7">
          <div className="mb-3 flex items-baseline justify-between px-1">
            <h2 className="text-ui-body font-semibold text-ink">
              {t("继续看 ", "More ")}<span className="num font-normal text-ink-4">{filtered ? t(`${shown.length} 条，名次是总榜的名次`, `${shown.length}, ranked as on the full list`) : `No.${pad(others[0]!.rank)}–${pad(others[others.length - 1]!.rank)}`}</span>
            </h2>
            <span className="hidden text-ui-caption text-ink-4 wide:block">{t("每年被引用 · 评分 · 一周涨跌", "Citations per year · Score · Weekly change")}</span>
          </div>
          <ol className="card divide-y divide-line-soft overflow-hidden">
            {others.map(({ row, rank }) => <Row key={`${row.href}-${row.name}`} row={row} rank={rank} since={since} tab={tab} />)}
          </ol>
          {!filtered && !!list.dropped?.length && (
            <p className="mt-2 px-1 text-ui-caption text-ink-4">
              {t(`${day(since)} 以来掉出前 ${SHOW}：`, `Fell out of the top ${SHOW} since ${day(since)}: `)}
              {list.dropped.map((item, index) => (
                <span key={item.href}>
                  {index > 0 && t("、", ", ")}
                  <IntentLink to={item.href} className="text-ink-3 hover:text-accent">{item.name}</IntentLink>
                  <span className="num">{t(`（现第 ${item.rank}）`, ` (now ${item.rank})`)}</span>
                </span>
              ))}
            </p>
          )}
        </section>
      )}
      {!filtered && (
        <div className={`mt-6 grid gap-3 lg:mt-7 lg:gap-4 ${list.upcoming?.length ? "lg:grid-cols-2" : ""}`}>
          <Directions list={list} />
          <Calendar list={list} />
        </div>
      )}
      {!filtered && <Candidates items={list.candidates ?? []} />}
    </>
  );
}
