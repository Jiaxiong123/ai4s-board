import { useLoaderData, useSearchParams } from "react-router";
import type { Route } from "./+types/hot";
import type { HotBoard } from "@aihot/companies/hot";
import type { HotResponse } from "@aihot/contracts/site";
import { beijingDate } from "@aihot/contracts/time";
import { SEO_TITLES, SITE, subjectAfter, withSubject } from "@aihot/site";
import { ENGLISH } from "@aihot/contracts/english";
import { cachedPage, loadOr404, pagePathname } from "../lib/api.server";
import { pageReuse } from "../lib/page-reuse";
import { archiveLd, breadcrumbLd, pageMeta } from "../lib/seo";
import { monthDay, monthDayTime } from "../lib/format";
import { Badge } from "../components/ui/Badge";
import { IconChevronDown, IconInfo } from "../components/icons";
import { PhoneBar } from "../components/shell/PhoneBar";
import { navUp } from "../components/shell/nav";
import { scrollBehavior } from "../lib/motion";
import { foldTo } from "../lib/disclosure";
import type { Screen } from "../components/shell/screens";
import { apiIn, L, localeOf, translator, useT } from "../lib/i18n";
import { BADGES, Events } from "../features/hot/Events";
import { Board } from "../features/hot/Board";
import { Today } from "../features/hot/Today";
import { WatchChanges } from "../features/hot/Watch";

export const handle: Screen = { tab: navUp("/hot").tab, name: L("热点", "Trending") };
export { pageHeaders as headers } from "../lib/api.server";
// 分栏和筛选只是网址后面的参数，同一份数据，不用再问服务器。
export const { clientLoader, shouldRevalidate } = pageReuse<typeof loader>((url) => url.pathname);

const EMPTY_LIST = { rows: [], directions: [] };
/** 三张研究榜出错时用空榜顶上：「动态」照常显示，研究榜那几栏显示「还在整理」。 */
const EMPTY_BOARD: HotBoard = { drugs: EMPTY_LIST, models: EMPTY_LIST, papers: EMPTY_LIST, today: [] };

export async function loader({ request }: { request: Request }) {
  const [hot, board] = await Promise.all([
    loadOr404<HotResponse>(apiIn("/hot", localeOf(pagePathname(request))), { signal: request.signal }),
    loadOr404<HotBoard>("/api/ai4s-hot", { signal: request.signal }).catch((error: unknown) => {
      if (request.signal.aborted) throw error;
      return EMPTY_BOARD;
    }),
  ]);
  // 研究榜没取到时 board 是空榜兜底，「关注」不能拿它判断谁下榜了。
  return cachedPage(120, { hot, board, boardOk: board !== EMPTY_BOARD });
}

export function meta({ loaderData, location }: Route.MetaArgs) {
  const locale = localeOf(location.pathname);
  const t = translator(locale);
  const hot = loaderData?.hot;
  const entries = hot?.entries ?? [];
  const title = t(SEO_TITLES.hot, ENGLISH?.seoTitles.hot ?? SEO_TITLES.hot);
  // A search result answers "what is hot today" with the three events the page leads with, dated by the ranking.
  const lead = hot?.computedAt && entries.length
    ? t(
        `${subjectAfter(monthDay(beijingDate(hot.computedAt)), "热点")}：${entries.slice(0, 3).map((e) => e.story.title).join("；")}。`,
        `Trending in ${SITE.subject} on ${monthDay(beijingDate(hot.computedAt), undefined, "en")}: ${entries.slice(0, 3).map((e) => e.story.title).join("; ")}.`,
      )
    : "";
  return pageMeta({
    locale,
    title,
    description: t(
      `${lead}${subjectAfter("过去 48 小时", "圈")}讨论最多的事件，加上药物、模型、论文三张榜：每条都写明凭什么排在这里。`,
      `${lead && `${lead} `}The most-discussed ${SITE.subject} stories of the last 48 hours, plus lists of drugs, models and papers, each saying why it ranks there.`,
    ),
    path: "/hot",
    image: "/og/pages/hot.png",
    jsonLd: [
      ...(entries.length ? [archiveLd("/hot", title, entries.map((e) => ({ path: `/story/${e.story.publicId}`, name: e.story.title })), locale)] : []),
      breadcrumbLd([{ name: SITE.name, path: "/" }, { name: t(withSubject("热点榜"), `Trending in ${SITE.subject}`), path: "/hot" }], locale),
    ],
  });
}

const TABS = [
  { key: "events", label: L("动态", "News"), lede: L("过去 48 小时，讨论最多的事件", "The most-discussed stories of the last 48 hours") },
  { key: "drugs", label: L("药物", "Drugs"), lede: L("在研药，按对照试验的疗效、证据和被引用排", "Drugs in development, by controlled-trial results, evidence and citations") },
  { key: "models", label: L("模型", "Models"), lede: L("AI 模型，按近期被引用、增速和使用排", "AI models, by recent citations, growth and use") },
  { key: "papers", label: L("论文", "Papers"), lede: L("近一年的期刊论文，按每月被引用的速度排", "Journal papers from the past year, by citations per month") },
] as const;

/** 每张研究榜的评分写在页脚「怎么算」里。 */
const HOW = {
  drugs: [
    L("满分 100：疗效比对照组好 40（没有对照 20，差不多 5，不如对照 0），随机对照 15，3 期 15（2 期 8，1 期 3），论文被引用最多 30。", "Out of 100: beat the control 40 (no control 20, similar 5, worse 0), randomized 15, phase 3 15 (phase 2 8, phase 1 3), paper citations up to 30."),
    L("「下一个看点」来自 ClinicalTrials.gov 上药企自己登记的主要结果日期，常常推迟；结果也可能先在发布会或学术会上讲了，登记还没更新。", "\"Next\" dates are what sponsors registered on ClinicalTrials.gov and often slip; results may be presented before the registry catches up."),
  ],
  models: [
    L("满分 100：今年被引用最多 40，增速（今年按天数折算全年，和去年比，多 300% 给满）最多 30，GitHub 收藏最多 30。没开源的没有收藏这一项。", "Out of 100: citations this year up to 40, growth over last year up to 30 (full at +300%, this year projected from the days so far), GitHub stars up to 30."),
    L("小柱子是近五年每年被引用的次数，今年淡色部分是按天数折算的全年。", "The small bars are citations per year for five years; the faint part of this year is projected."),
  ],
  papers: [
    L("按发表以来每月被引用的速度打分，新论文不吃亏。预印本、综述和述评不收。", "Scored by citations per month since publication, so new papers are not at a disadvantage. No preprints, reviews or editorials."),
    L("「引用了榜上的模型」按参考文献对出来：参考文献里有那个模型的原文，才算。", "\"Cites\" comes from the reference list: a model counts only when its paper is in it."),
  ],
} as const;

/** Opens "怎么算" at the foot of the page and brings it into view. */
function showMethod() {
  const method = document.getElementById("hot-method") as HTMLDetailsElement | null;
  if (!method) return;
  foldTo(method, true);
  // To its start rather than its centre: the section is still opening, so its centre is not yet where it will be.
  method.scrollIntoView({ behavior: scrollBehavior(), block: "start" });
}

function EventsMethod() {
  const t = useT();
  return (
    <>
      <p>
        {t(
          "热度看的是有多少账号和机构在讨论同一件事：同一家重复发只算一次，越近的讨论分量越重，每过 24 小时减半。它反映讨论有多热闹，不代表报道质量。",
          "Heat measures how many accounts and organizations are discussing the same story. Repeat posts by the same account or organization count once, and newer posts carry more weight, halving every 24 hours. Heat shows how lively the discussion is, not how good the coverage is.",
        )}
      </p>
      <p>
        {t(
          "榜单只看过去 48 小时。走势只拿同一批一直在看的来源比较，反映的是我们看得到的范围，不代表全网人数；没有可比的历史时，不画走势线。",
          "The list covers the last 48 hours. Trend lines only compare sources we've tracked continuously, so they reflect our coverage rather than everyone online. When there isn't enough comparable history, no trend line is shown.",
        )}
      </p>
      <p>
        {t(
          "来源名单只列能公开阅读的报道；参与讨论的还有一些不在名单里展示的账号和机构。同一家机构在不同平台发帖合并算一家，所以参与者可能比来源还少。点进事件，可以看各方的报道和观点。",
          "The source list includes only public reports; some accounts and organizations in the discussion are not shown in it. An organization posting on several platforms counts as one, so there can be fewer participants than sources. Open a story to see the reports and views from different sides.",
        )}
      </p>
      <dl className="flex flex-wrap gap-x-5 gap-y-1.5 pt-1">
        {Object.values(BADGES).map((b) => (
          <div key={b.label.zh} className="flex items-center gap-1.5">
            <dt>
              <Badge tone={b.tone}>{t(b.label)}</Badge>
            </dt>
            <dd>{t(b.hint)}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}

export default function HotPage() {
  const t = useT();
  const { hot, board, boardOk } = useLoaderData<typeof loader>();
  const [params, setParams] = useSearchParams();
  const current = TABS.find((item) => item.key === params.get("tab")) ?? TABS[0];
  const tab = current.key;
  // 换栏时方向和「和我有关」的筛选不带过去。
  const setTab = (key: string) => setParams(key === "events" ? {} : { tab: key }, { replace: true, preventScrollReset: true });
  return (
    <div className="pb-10">
      <PhoneBar
        title={t("热点", "Trending")}
        actions={
          <button type="button" onClick={showMethod} className="flex h-11 items-center gap-1 px-3 text-ui-body-sm text-accent active:opacity-50">
            <IconInfo size={17} />{t(" 怎么算", " How it works")}
          </button>
        }
      />
      <header className="pb-3 pt-0.5 lg:flex lg:flex-wrap lg:items-end lg:justify-between lg:gap-x-6 lg:gap-y-2 lg:pb-5 lg:pt-1">
        <div>
          <div className="hidden items-center gap-2 text-ui-caption font-semibold tracking-[0.08em] text-hot lg:flex">
            <span className="live-dot" aria-hidden="true" />
            {t("实时热度", "Live")}
          </div>
          <h1 data-page-title="" className="text-ui-title-5 font-bold leading-[1.25] tracking-[-0.01em] text-ink lg:mt-1.5 lg:text-ui-title-2 lg:leading-[1.3]">{t(withSubject("热点榜"), `Trending in ${SITE.subject}`)}</h1>
          <p className="mt-1 text-ui-caption-lg leading-relaxed text-ink-4 lg:mt-1.5 lg:text-ui-label-lg lg:text-ink-3">
            {tab === "events"
              ? t(
                  <>过去 {hot.windowHours}{` 小时，${withSubject("圈")}讨论最多的 `}{hot.entries.length || 10} 件事</>,
                  <>The {hot.entries.length || 10} most-discussed {SITE.subject} {(hot.entries.length || 10) === 1 ? "story" : "stories"} of the last {hot.windowHours} hours</>,
                )
              : t(current.lede)}
            {hot.computedAt && (
              <span className="lg:hidden">
                {" · "}
                {t(<><span className="num">{monthDayTime(hot.computedAt)}</span> 更新</>, <>Updated <span className="num">{monthDayTime(hot.computedAt, "en")}</span> GMT+8</>)}
              </span>
            )}
          </p>
        </div>
        {hot.computedAt && (
          <p className="hidden text-ui-caption text-ink-4 lg:block">
            {t(<><span className="num">{monthDayTime(hot.computedAt)}</span> 更新 · </>, <>Updated <span className="num">{monthDayTime(hot.computedAt, "en")}</span> GMT+8 · </>)}
            <button type="button" onClick={showMethod} className="text-accent hover:underline">{t("怎么算", "How it works")}</button>
          </p>
        )}
      </header>

      <Today picks={board.today} />
      {boardOk && <WatchChanges board={board} />}

      <nav aria-label={t("榜单", "Lists")} className="mb-4 mt-1 flex gap-6 overflow-x-auto border-b border-line-soft">
        {TABS.map((item) => (
          <button
            key={item.key}
            type="button"
            aria-pressed={tab === item.key}
            onClick={() => setTab(item.key)}
            className={`-mb-px shrink-0 border-b-2 pb-2.5 pt-1 text-ui-body transition-colors ${tab === item.key ? "border-accent font-semibold text-ink" : "border-transparent text-ink-4 hover:text-ink-2"}`}
          >
            {t(item.label)}
          </button>
        ))}
      </nav>

      {tab === "events" ? <Events hot={hot} /> : <Board list={board[tab]} tab={tab} />}

      <details id="hot-method" className="disclosure group/method mt-8 scroll-mt-[calc(var(--bar-h)+16px)] text-ui-caption text-ink-4">
        <summary className="flex items-center gap-1.5 py-1 transition-colors hover:text-ink-2">
          <IconInfo size={15} />
          {tab === "events" ? t("热度是怎么算的？", "How is heat calculated?") : t("评分是怎么算的？", "How is the score calculated?")}
          <span className="ml-auto inline-flex items-center gap-0.5">
            <span className="while-closed group-open/method:hidden">{t("了解榜单", "Learn more")}</span>
            <span className="while-open hidden group-open/method:inline">{t("收起", "Hide")}</span>
            <IconChevronDown size={13} className="turn group-open/method:rotate-180" />
          </span>
        </summary>
        <div className="max-w-[760px] space-y-2 pb-2 pl-[21px] pt-2 leading-[1.75] text-ink-3">
          {tab === "events" ? <EventsMethod /> : HOW[tab].map((line) => <p key={line.zh}>{t(line)}</p>)}
        </div>
      </details>
    </div>
  );
}
