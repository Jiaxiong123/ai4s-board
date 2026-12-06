// 「动态」栏：引擎原本的热点榜，过去 48 小时讨论最多的事件。照原样搬过来，只是放进了分栏。
import type { HotEntryView, HotResponse } from "@aihot/contracts/site";
import { shortAddresses } from "@aihot/contracts/addresses";
import { IntentLink } from "../../components/ui/IntentLink";
import { Badge } from "../../components/ui/Badge";
import { EmptyState } from "../../components/ui/Page";
import { Picture } from "../../components/ui/Picture";
import { formatCount } from "../../lib/format";
import { L, useLocale, useT, type Phrase } from "../../lib/i18n";
import { Sparkline } from "./Sparkline";
import { Faces } from "./Faces";
import { Delta } from "./Delta";

export const BADGES: Record<HotEntryView["badges"][number], { label: Phrase; tone: "hot" | "accent" | "amber"; hint: Phrase }> = {
  surge: { label: L("爆", "Surging"), tone: "hot", hint: L("讨论快速增加", "Discussion is growing fast") },
  new: { label: L("新", "Just in"), tone: "accent", hint: L("首报 6 小时内", "First reported in the last 6 hours") },
  rising: { label: L("发酵中", "Heating up"), tone: "amber", hint: L("讨论仍在增加", "Discussion is still growing") },
};

const RANK_COLOR = ["text-rank-1", "text-rank-2", "text-rank-3"];
export const rankColor = (rank: number) => RANK_COLOR[rank - 1] ?? "text-rank-rest";
export const pad = (rank: number) => String(rank).padStart(2, "0");
const num = formatCount;

/** "某媒体、某账号 等 4 个来源 · 7 位参与者". */
function Voices({ e }: { e: HotEntryView }) {
  const t = useT();
  const locale = useLocale();
  const names = e.sourceNames.slice(0, 2);
  const others = e.sourceCount - names.length;
  return (
    <span className="min-w-0 text-ui-caption-lg leading-snug text-ink-4">
      {/* Lines break between the phrases, never inside one. */}
      <span className="whitespace-nowrap">
        {t(
          <>
            {names.length > 0 && <span className="text-ink-3">{names.join("、")}</span>}
            {e.sourceCount > names.length ? ` 等 ${e.sourceCount} 个来源` : names.length ? " 报道" : `${e.sourceCount} 个来源`}
          </>,
          names.length === 0 ? (
            <>{e.sourceCount} {e.sourceCount === 1 ? "source" : "sources"}</>
          ) : others > 0 ? (
            <><span className="text-ink-3">{names.join(", ")}</span> and {others} more</>
          ) : (
            <>Covered by <span className="text-ink-3">{names.join(" and ")}</span></>
          ),
        )}
      </span>
      <span className="mx-1.5 text-line-strong">·</span>
      <span className="whitespace-nowrap">
        <span className="num">{num(e.participantCount, locale)}</span>{t(" 位参与者", e.participantCount === 1 ? " participant" : " participants")}
      </span>
    </span>
  );
}

function Badges({ e }: { e: HotEntryView }) {
  const t = useT();
  return e.badges.map((b) => (
    <Badge key={b} tone={BADGES[b].tone} title={t(BADGES[b].hint)}>
      {t(BADGES[b].label)}
    </Badge>
  ));
}

/** The whole card opens the event; the title carries the link and stretches over the card. */
function StoryLink({ e, className }: { e: HotEntryView; className: string }) {
  return (
    <IntentLink viewTransition to={`/story/${e.story.publicId}`} className={`transition-colors after:absolute after:inset-0 after:content-[''] ${className}`}>
      {e.story.title}
    </IntentLink>
  );
}

/**
 * The lead card's picture slot when the story has no picture of its own: its day of heat, drawn large
 * on a faint wash, with where it peaked. Without enough comparable hours the text takes the width.
 */
function HeatPanel({ e }: { e: HotEntryView }) {
  const t = useT();
  const locale = useLocale();
  const seen = e.spark.filter((v): v is number => v !== null);
  const peak = Math.max(...seen);
  const peakAt = e.spark.findIndex((v) => v === peak);
  return (
    <div className="order-first flex aspect-[2/1] flex-col rounded-panel bg-accent-softer p-4 ring-1 ring-inset ring-line-soft xl:order-none xl:aspect-[16/10] dark:bg-accent-soft">
      <div className="flex items-baseline justify-between text-ui-caption-md text-ink-4">
        <span className="font-semibold text-ink-3">{t("24 小时热度", "24-hour heat")}</span>
        <span>
          {t("峰值 ", "Peak ")}<span className="mono text-ink-2">{num(Math.round(peak), locale)}</span>
          {peakAt >= 0 && <span> · {peakAt === e.spark.length - 1 ? t("当前", "now") : t(`${e.spark.length - 1 - peakAt} 小时前`, `${e.spark.length - 1 - peakAt}h ago`)}</span>}
        </span>
      </div>
      <Sparkline values={e.spark} className="mt-3 min-h-0 w-full flex-1" />
      <div className="mt-2 flex justify-between text-ui-caption-sm text-ink-4">
        <span>{t("24 小时前", "24h ago")}</span>
        <span>{t("现在", "Now")}</span>
      </div>
    </div>
  );
}

/** No. 1: the event people are talking about most, with its picture, digest, latest turn and day of heat. */
function Lead({ e }: { e: HotEntryView }) {
  const t = useT();
  const locale = useLocale();
  const panel = !e.cover && e.spark.filter((v) => v !== null).length >= 3;
  return (
    <article className="card card-hover group relative flex flex-col overflow-hidden p-5 sm:p-6">
      <div className="flex items-center gap-2.5">
        <span className={`mono text-ui-caption font-bold tracking-[0.16em] ${rankColor(e.rank)}`}>NO.{pad(e.rank)}</span>
        <Badges e={e} />
        <Delta trend={e.trend} pct={e.trendPct} className="ml-auto" />
      </div>
      <div className={`mt-4 grid gap-5 ${e.cover || panel ? "xl:grid-cols-[minmax(0,1fr)_minmax(0,0.72fr)] xl:gap-7" : ""}`}>
        <div className="min-w-0">
          <h2 className="text-ui-heading-plus font-bold leading-[1.4] tracking-[-0.01em] text-ink sm:text-ui-heading-lg-md lg:text-ui-title-1 lg:leading-[1.38]">
            <StoryLink e={e} className="group-hover:text-accent" />
          </h2>
          {e.summary && <p className="mt-3 line-clamp-3 text-ui-body-sm leading-[1.75] text-ink-3">{shortAddresses(e.summary)}</p>}
        </div>
        {e.cover ? (
          <div className="order-first overflow-hidden well rounded-panel xl:order-none">
            <Picture src={e.cover.url} srcSet={e.cover.srcSet} sizes="(min-width: 1280px) calc(28vw - 96px), (min-width: 1024px) calc(58vw - 180px), (min-width: 640px) 568px, calc(100vw - 74px)" width={e.cover.width ?? undefined} height={e.cover.height ?? undefined} alt="" loading="eager" fetchPriority="high" decoding="async" className="aspect-[16/9] size-full object-cover transition-transform duration-(--dur-move) group-hover:scale-[1.02] xl:aspect-[16/10]" />
          </div>
        ) : (
          panel && <HeatPanel e={e} />
        )}
      </div>
      {/* Side by side while the card is wide enough; on a narrow card the day of heat and the index
          move under the voices, to the right, instead of squeezing them into a column. */}
      <div className="mt-auto flex flex-wrap items-end gap-x-6 gap-y-4 pt-5">
        <div className="min-w-0 flex-[1_1_18rem] space-y-2.5">
          {e.latest && (
            <p className="line-clamp-2 text-ui-label leading-[1.7] text-ink-2">
              <span className="mr-2 text-ui-caption font-semibold text-accent">{t("最新进展", "Latest update")}</span>
              {e.latest}
            </p>
          )}
          {/* The voices drop under the faces when the card is too narrow for both (small phones). */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <Faces participants={e.participants} total={e.participantCount} size={24} />
            <Voices e={e} />
          </div>
        </div>
        <div className="flex w-full shrink-0 items-end justify-between gap-5 sm:ml-auto sm:w-auto sm:justify-end">
          {!panel && <Sparkline values={e.spark} className="h-10 w-[140px]" />}
          <div className="text-right">
            <div className="mono text-ui-display-1 font-semibold leading-none tracking-[-0.03em] text-ink">{num(Math.round(e.heat), locale)}</div>
            <div className="mt-1 text-ui-caption-md text-ink-4">{t("热度指数", "Heat index")}</div>
          </div>
        </div>
      </div>
    </article>
  );
}

/** No. 2 and 3: the same card, smaller, without the picture. */
function Runner({ e }: { e: HotEntryView }) {
  const t = useT();
  const locale = useLocale();
  return (
    <article className="card card-hover group relative flex flex-col px-5 py-4">
      <div className="flex items-center gap-2.5">
        <span className={`mono text-ui-caption font-bold tracking-[0.16em] ${rankColor(e.rank)}`}>NO.{pad(e.rank)}</span>
        <Badges e={e} />
        <Delta trend={e.trend} pct={e.trendPct} className="ml-auto" />
      </div>
      <h2 className="mt-2.5 line-clamp-2 text-ui-body-lg font-[650] leading-[1.5] text-ink">
        <StoryLink e={e} className="group-hover:text-accent" />
      </h2>
      {e.summary && <p className="mt-1.5 line-clamp-2 text-ui-label leading-[1.7] text-ink-3 lg:line-clamp-1">{shortAddresses(e.summary)}</p>}
      <div className="mt-auto flex flex-wrap items-end justify-between gap-x-4 gap-y-2 pt-3">
        <div className="flex min-w-0 flex-col gap-1.5">
          <Faces participants={e.participants} total={e.participantCount} size={20} />
          <span className="text-ui-caption text-ink-4">
            <span className="whitespace-nowrap"><span className="num">{e.sourceCount}</span>{t(" 个来源", e.sourceCount === 1 ? " source" : " sources")}</span> ·{" "}
            <span className="whitespace-nowrap"><span className="num">{num(e.participantCount, locale)}</span>{t(" 位参与者", e.participantCount === 1 ? " participant" : " participants")}</span>
          </span>
        </div>
        <div className="ml-auto flex items-end gap-3">
          <Sparkline values={e.spark} className="h-7 w-[92px]" />
          <span className="mono text-ui-heading-lg font-semibold leading-none tracking-[-0.02em] text-ink">{num(Math.round(e.heat), locale)}</span>
        </div>
      </div>
    </article>
  );
}

/** No. 4–10: a row each, with a line of the digest, faces, the day of heat and the index. */
function Row({ e }: { e: HotEntryView }) {
  const t = useT();
  const locale = useLocale();
  return (
    <li className="group relative grid grid-cols-[30px_minmax(0,1fr)] items-start gap-x-3 px-4 py-3 transition-colors hover:bg-bg-sunk/70 sm:px-5 wide:grid-cols-[44px_minmax(0,1fr)_auto_104px_76px] wide:items-center wide:gap-x-6 wide:px-6 wide:py-3.5 dark:hover:bg-bg-muted/40">
      <span className={`mono text-ui-body-lg font-semibold leading-[24px] wide:text-ui-subheading-sm ${rankColor(e.rank)}`} aria-label={t(`热度排名第 ${e.rank} 位`, `No. ${e.rank} by heat`)}>
        {pad(e.rank)}
      </span>
      <div className="min-w-0">
        <h3 className="text-ui-body font-[650] leading-[1.55] text-ink">
          <StoryLink e={e} className="group-hover:text-accent" />
          {e.badges.length > 0 && (
            <span className="ml-2 inline-flex translate-y-[-2px] gap-1 align-middle">
              <Badges e={e} />
            </span>
          )}
        </h3>
        {e.summary && <p className="mt-0.5 line-clamp-2 text-ui-label leading-[1.65] text-ink-4 wide:line-clamp-1">{shortAddresses(e.summary)}</p>}
        <div className="mt-2 flex items-center gap-2.5 wide:hidden">
          <Faces participants={e.participants} total={e.participantCount} size={20} />
          <span className="text-ui-caption text-ink-4">
            <span className="num">{e.sourceCount}</span>{t(" 个来源", e.sourceCount === 1 ? " source" : " sources")}
          </span>
          <span className="ml-auto flex items-center gap-2">
            <span className="mono text-ui-subheading-sm font-semibold leading-none text-ink">{num(Math.round(e.heat), locale)}</span>
            <Delta trend={e.trend} pct={e.trendPct} />
          </span>
        </div>
      </div>
      <div className="hidden items-center gap-2.5 wide:flex">
        <Faces participants={e.participants} total={e.participantCount} size={20} />
      </div>
      <Sparkline values={e.spark} className="hidden h-7 w-[104px] wide:block" />
      <div className="hidden flex-col items-end gap-1 wide:flex">
        <span className="mono text-ui-heading font-semibold leading-none tracking-[-0.02em] text-ink">{num(Math.round(e.heat), locale)}</span>
        <Delta trend={e.trend} pct={e.trendPct} />
      </div>
    </li>
  );
}

export function Events({ hot }: { hot: HotResponse }) {
  const t = useT();
  const [lead, ...rest] = hot.entries;
  const runners = rest.slice(0, 2);
  const others = rest.slice(2);
  if (!lead) {
    return (
      <div className="card rounded-sheet">
        <EmptyState title={t("暂时没有热点", "Nothing trending right now")}>{t("还没有足够多来源共同讨论的事件。", "No story is being discussed by enough sources yet.")}</EmptyState>
      </div>
    );
  }
  return (
    <>
      <section aria-label={t("热度前三", "Top 3 by heat")} className="grid grid-cols-1 gap-3 lg:grid-cols-12 lg:gap-4">
        <div className="grid grid-cols-1 lg:col-span-7 lg:row-span-2 xl:col-span-8">
          <Lead e={lead} />
        </div>
        {runners.map((e) => (
          <div key={e.story.publicId} className="grid grid-cols-1 lg:col-span-5 xl:col-span-4">
            <Runner e={e} />
          </div>
        ))}
      </section>

      {others.length > 0 && (
        <section aria-label={t("其余热点", "More trending stories")} className="mt-6 lg:mt-7">
          <div className="mb-3 flex items-baseline justify-between px-1">
            <h2 className="text-ui-body font-semibold text-ink">
              {t("继续看 ", "Also trending ")}<span className="num font-normal text-ink-4">No.{pad(others[0]!.rank)}–{pad(others[others.length - 1]!.rank)}</span>
            </h2>
            <span className="hidden text-ui-caption text-ink-4 wide:block">{t("参与者 · 24 小时走势 · 热度指数", "Participants · 24-hour trend · Heat index")}</span>
          </div>
          <ol className="card divide-y divide-line-soft overflow-hidden">
            {others.map((e) => (
              <Row key={e.story.publicId} e={e} />
            ))}
          </ol>
        </section>
      )}
    </>
  );
}
