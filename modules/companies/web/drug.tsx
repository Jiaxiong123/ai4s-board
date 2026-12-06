import { data, useLoaderData } from "react-router";
import { BackLink } from "@aihot/web/components/shell/BackLink";
import { PhoneBar } from "@aihot/web/components/shell/PhoneBar";
import { Figure } from "@aihot/web/components/ui/Figure";
import type { Screen } from "@aihot/web/components/shell/screens";
import { cachedPage, loadOr404, pageHeaders } from "@aihot/web/lib/api.server";
import { pageMeta } from "@aihot/web/lib/seo";
import type { Catalyst } from "../catalyst.ts";
import type { Dossier } from "../facts.ts";
import type { Standing } from "../hot.ts";
import type { DrugNeighbors } from "../peers.ts";
import { DossierLayout, DrugList, FIGURE, Hero, Peers, Sources, StandingCard, Tile, Tiles } from "./dossier-ui.tsx";

export const handle: Screen = { home: "featured" };
export { pageHeaders as headers };

export async function loader({ params, request }: { params: { slug?: string; drug?: string }; request: Request }) {
  const slug = params.slug ?? "";
  const drug = params.drug ?? "";
  if (!/^[a-z0-9-]+$/.test(slug) || !/^[a-z0-9\u4e00-\u9fff]+$/.test(drug)) throw data({ message: "not_found" }, { status: 404 });
  const dossier = await loadOr404<Dossier>(`/api/companies/${slug}/drugs/${encodeURIComponent(drug)}`, { signal: request.signal });
  return cachedPage(60, dossier);
}

export function meta({ data: page, params }: { data?: Dossier; params: { slug?: string; drug?: string } }) {
  return pageMeta({
    locale: "zh",
    title: page?.name ? `${page.name} 的药物档案` : "药物档案",
    description: page?.intro || page?.kicker || "在研药物的试验、结果和来历",
    path: `/topics/${params.slug ?? ""}/drugs/${params.drug ?? ""}`,
  });
}

function signed(text: string): string {
  if (text.startsWith("-")) return text.replace("-", "−");
  return text.startsWith("+") || text === "0" ? text : `+${text}`;
}

function Chart({ results }: { results: NonNullable<Dossier["results"]> }) {
  const values = results.points.flatMap((point) => [point.value, point.low, point.high].filter((value): value is number => value !== null));
  const min = Math.min(0, ...values);
  const max = Math.max(0, ...values);
  const span = max - min || 1;
  const x = (value: number) => ((value - min) / span) * 100;
  return (
    <div className="mt-3">
      {results.points.map((point) => {
        const placebo = /安慰剂|placebo/i.test(point.label);
        const color = placebo ? "bg-ink-4" : "bg-accent";
        const hasRange = point.low !== null && point.high !== null;
        const title = hasRange ? `${point.label}：${signed(point.text)}（${point.low} 到 ${point.high}）` : `${point.label}：${signed(point.text)} ${results.unit}`;
        return (
          <div key={point.label} className="grid grid-cols-[minmax(0,5.75rem)_minmax(0,1fr)_4.25rem] items-center gap-2 py-1.5 text-ui-caption sm:grid-cols-[minmax(0,8.5rem)_minmax(0,1fr)_4.5rem]" title={title}>
            <span className="min-w-0 break-words text-ink">{point.label}</span>
            <span className="relative h-4 min-w-0">
              <span className="absolute inset-y-0 w-px bg-line" style={{ left: `${x(0)}%` }} />
              {hasRange && <span className={`absolute top-1/2 h-0.5 -translate-y-1/2 ${color}`} style={{ left: `${x(point.low!)}%`, width: `${Math.max(0, x(point.high!) - x(point.low!))}%` }} />}
              <span className={`absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ${color}`} style={{ left: `${x(point.value)}%` }} />
            </span>
            <span className="num text-right text-ink">{signed(point.text)}</span>
          </div>
        );
      })}
    </div>
  );
}

function Figures({ figures }: { figures: Dossier["figures"] }) {
  if (!figures.length) return null;
  return (
    <div className="mt-4 grid gap-3 md:grid-cols-2">
      {figures.map((figure) => (
        <Figure key={figure.src} src={figure.src} caption={figure.caption} className={FIGURE} />
      ))}
    </div>
  );
}

/** 按登记画的试验示意图：入组 → 分组 → 各组 → 主要终点。宽屏横着排，手机竖着排。 */
function Scheme({ scheme, stack = false }: { scheme: NonNullable<Dossier["scheme"]>; stack?: boolean }) {
  const arrow = <span aria-hidden="true" className="self-center text-center text-ui-body text-ink-4"><span className={stack ? "" : "md:hidden"}>↓</span>{!stack && <span className="hidden md:inline">→</span>}</span>;
  const box = "rounded-tile bg-surface px-3 py-2.5 ring-1 ring-inset ring-line-soft";
  return (
    <figure className="flex flex-col justify-center rounded-panel bg-accent-softer p-4 ring-1 ring-inset ring-line-soft dark:bg-accent-soft">
      <div className={`grid grid-cols-[minmax(0,1fr)] gap-2 ${stack ? "" : "md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1.35fr)_auto_minmax(0,1fr)] md:gap-3"}`}>
        <div className={`${box} self-center`}>
          <span className="block text-ui-caption text-ink-4">入组</span>
          <b className="num block text-ui-body-sm text-ink">{scheme.enrollment ? `${scheme.enrollment.toLocaleString("zh-CN")} 人` : "人数未登记"}</b>
          {scheme.who && <span className="mt-0.5 block text-ui-caption text-ink-3">{scheme.who}</span>}
        </div>
        {arrow}
        <div className="min-w-0 self-center">
          {scheme.split && <span className="mb-1.5 block text-center text-ui-caption font-semibold text-accent-ink">{scheme.split}</span>}
          <ol className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
            {scheme.arms.map((arm) => (
              <li key={arm.label} className={`${box} flex min-w-0 items-baseline justify-between gap-2 py-1.5 ${arm.control ? "" : "ring-accent/40"}`}>
                <span className="min-w-0 truncate text-ui-label font-semibold text-ink" title={arm.label}>{arm.label}</span>
                {arm.role && <span className={`shrink-0 text-ui-caption ${arm.control ? "text-ink-4" : "text-accent"}`}>{arm.role}</span>}
              </li>
            ))}
            {scheme.more > 0 && <li className="text-center text-ui-caption text-ink-4">另外 {scheme.more} 组</li>}
          </ol>
        </div>
        {arrow}
        <div className={`${box} self-center`}>
          <span className="block text-ui-caption text-ink-4">主要终点{scheme.weeks ? ` · 第 ${scheme.weeks} 周` : ""}</span>
          <b className={`block break-words text-ink ${scheme.primary.length > 40 ? "text-ui-label font-medium" : "text-ui-body-sm"}`}>{scheme.primary || "登记里没写"}</b>
        </div>
      </div>
      <figcaption className="mt-3 text-ui-caption text-ink-4">按 ClinicalTrials.gov 登记画的示意图，不是论文原图 · {scheme.phase} · {scheme.nctId}</figcaption>
    </figure>
  );
}

interface Step { date: string; label: string; open: boolean; future: boolean; nctId?: string }

/** 专利、各期试验、论文和还没出的结果排在一条线上；空心点是还没出的，「今天」以后的线是虚的。 */
function Journey({ timeline, ahead }: { timeline: Dossier["timeline"]; ahead: Catalyst[] }) {
  const steps: Array<Step | null> = [
    ...timeline.map((event) => ({ date: event.date, label: event.label, open: event.label.includes("计划"), future: event.label.includes("计划") })),
    ...ahead.map((item) => ({ date: item.date, label: `${item.label}主要结果：${item.note}`, open: true, future: item.kind === "upcoming", nctId: item.nctId })),
  ].sort((a, b) => a.date.localeCompare(b.date));
  // null 是「今天」那一行。
  const now = steps.findIndex((step) => step?.future);
  steps.splice(now < 0 ? steps.length : now, 0, null);
  const dot = (step: Step) => step.open ? "border-2 border-accent bg-surface" : step.label.includes("试验") ? "bg-accent" : step.label.includes("专利") ? "bg-hot" : "bg-ink-3";
  const today = steps.indexOf(null);
  return (
    <ol>
      {steps.map((step, index) => {
        const line = `absolute w-px border-l border-line-strong ${index > today ? "border-dashed" : ""} ${index === 0 ? "top-2 bottom-0" : index === steps.length - 1 ? "top-0 h-2" : "inset-y-0"}`;
        if (!step) return (
          <li key="today" className="grid grid-cols-[4.75rem_1rem_minmax(0,1fr)] gap-x-2">
            <span />
            <span className="relative flex justify-center"><span className={line} /><span className="relative mt-1.5 h-0.5 w-3 bg-accent-ink" /></span>
            <span className="pb-3 text-ui-caption font-semibold text-accent-ink">今天</span>
          </li>
        );
        const year = step.date.slice(0, 4);
        const month = Number(step.date.slice(5, 7));
        const previous = steps.slice(0, index).findLast((other) => !!other);
        return (
          <li key={`${step.date}${step.label}${step.nctId ?? ""}`} className="grid grid-cols-[4.75rem_1rem_minmax(0,1fr)] gap-x-2">
            <span className="num pt-px text-ui-caption text-ink-4">
              {year !== previous?.date.slice(0, 4) && <b className="mr-1 text-ink-3">{year}</b>}
              {month ? `${month} 月` : ""}
            </span>
            <span className="relative flex justify-center">
              <span className={line} />
              <span className={`relative mt-1 size-2.5 rounded-full ${dot(step)}`} />
            </span>
            <span className={`pb-3 text-ui-body-sm ${step.open ? "text-ink-3" : ""}`}>
              {step.label}
              {step.nctId && <a href={`https://clinicaltrials.gov/study/${step.nctId}`} target="_blank" rel="noreferrer" className="ml-2 text-ui-caption text-ink-4 underline decoration-line underline-offset-2">{step.nctId}</a>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function Rows({ rows }: { rows: Array<{ dt: string; dd: string }> }) {
  return (
    <dl className="border-t border-line-soft">
      {rows.map((row) => (
        <div key={row.dt} className="grid grid-cols-[4.4rem_minmax(0,1fr)] gap-3 border-b border-line-soft py-2">
          <dt className="text-ui-caption text-ink-4">{row.dt}</dt>
          <dd className="min-w-0 whitespace-pre-wrap break-words text-ui-body-sm">{row.dd}</dd>
        </div>
      ))}
    </dl>
  );
}

export default function DrugPage() {
  const page = useLoaderData<typeof loader>() as Dossier & { standing?: Standing | null; neighbors?: DrugNeighbors | null };
  const standing = page.standing ?? null;
  const [lead, ...rest] = page.trials;
  // 第一张图（多半是论文的图 1：试验设计或主要结果）放在主卡上，其余按设计、结果分开放。
  const [cover, ...others] = page.figures;
  const designFigures = others.filter((figure) => !figure.results);
  const results = others.filter((figure) => figure.results);
  return (
    <article className="min-w-0 pb-10">
      <PhoneBar back={{ to: `/topics/${page.slug}`, label: page.company }} title={page.name} />
      <BackLink to={`/topics/${page.slug}`} label={page.company} showPrevious={false} />
      <DossierLayout
        main={(
          <>
            <Hero
              standing={standing}
              kicker={page.kicker}
              title={page.aliases.length ? `${page.name}（${page.aliases.join("，")}）` : page.name}
              intro={page.intro}
              facts={page.facts}
              media={cover ? <Figure key={cover.src} src={cover.src} caption={cover.caption} eager className={FIGURE} /> : page.scheme && <Scheme scheme={page.scheme} stack />}
            />
            <Tiles>
              {page.what && <Tile title="是什么，怎么起作用" wide={page.what.length > 140}><p className="whitespace-pre-wrap">{page.what}</p></Tile>}
              {page.innovation && <Tile title="创新点" wide={page.innovation.length > 140}><p className="whitespace-pre-wrap">{page.innovation}</p></Tile>}
              {page.summary && <Tile title="总结" wide={page.summary.length > 140}><p className="whitespace-pre-wrap">{page.summary}</p></Tile>}
              {(page.design.length > 0 || designFigures.length > 0) && (
                <Tile title="怎么设计出来的" wide>
                  {page.design.length > 0 && (
                    <ol className="grid gap-2">
                      {page.design.map((step, index) => (
                        <li key={step} className="grid grid-cols-[1.4rem_minmax(0,1fr)] gap-2">
                          <span className="mono mt-0.5 grid size-5 place-items-center rounded-full bg-accent-soft text-ui-caption font-semibold text-accent">{index + 1}</span>
                          <span>{step}</span>
                        </li>
                      ))}
                    </ol>
                  )}
                  <Figures figures={designFigures} />
                </Tile>
              )}
              {lead && (
                <Tile title="试验怎么做的" note={`${lead.nctId}，${lead.heading}`} wide>
                  {cover && page.scheme && <div className="mb-3"><Scheme scheme={page.scheme} /></div>}
                  <Rows rows={lead.rows} />
                  {rest.length > 0 && (
                    <details className="mt-3">
                      <summary className="cursor-pointer text-ui-label font-semibold text-accent">另外 {rest.length} 个试验</summary>
                      <div className="mt-2 grid gap-x-4 sm:grid-cols-2">
                        {rest.map((trial) => (
                          <details key={trial.nctId} className="border-b border-line-soft py-1.5">
                            <summary className="cursor-pointer text-ui-label text-ink-2">{trial.heading} · <span className="num text-ink-4">{trial.nctId}</span></summary>
                            <Rows rows={trial.rows} />
                          </details>
                        ))}
                      </div>
                    </details>
                  )}
                </Tile>
              )}
              {(page.results || results.length > 0) && (
                <Tile title="结果" note={page.results?.caption} wide>
                  {page.results && <Chart results={page.results} />}
                  {page.results?.aside && <p className="mt-3"><b>安全性：</b>{page.results.aside}</p>}
                  <Figures figures={results} />
                </Tile>
              )}
              {page.origin && (
                <Tile title={page.origin.title} wide>
                  {page.origin.rows.length > 0 && (
                    <dl className="border-t border-line-soft">
                      {page.origin.rows.map((row) => (
                        <div key={row.dt} className="grid grid-cols-[4.4rem_minmax(0,1fr)] gap-3 border-b border-line-soft py-2">
                          <dt className="text-ui-caption text-ink-4">{row.dt}</dt>
                          <dd className="min-w-0 break-words">{row.href ? <a href={row.href} className="underline decoration-line underline-offset-2">{row.text}</a> : row.text}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </Tile>
              )}
              {(page.timeline.length > 0 || !!page.ahead?.length) && (
                <Tile
                  title="一路怎么走来，接下来看什么"
                  note={`深色点是试验开始，灰点是论文发表，红点是专利，空心是还没出的主要结果。${page.ahead?.length ? "主要结果的日子是药企在 ClinicalTrials.gov 上自己登记的，常常推迟；结果也可能先在发布会或学术会上讲了，登记还没更新。" : ""}`}
                  wide
                >
                  <Journey timeline={page.timeline} ahead={page.ahead ?? []} />
                </Tile>
              )}
            </Tiles>
          </>
        )}
        side={(
          <>
            {standing && <StandingCard standing={standing} />}
            {standing && <Peers standing={standing} />}
            <DrugList title="同适应症、同期别的别家药" note="按登记的适应症配对，共同适应症多的在前；疗效是各家自己试验的数" items={page.neighbors?.rivals ?? []} />
            <DrugList title={`${page.company}的其他药`} items={page.neighbors?.sameCompany ?? []} />
            <Sources links={page.links} />
          </>
        )}
      />
    </article>
  );
}
