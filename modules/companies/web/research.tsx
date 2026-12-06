import { data, useLoaderData } from "react-router";
import { BackLink } from "@aihot/web/components/shell/BackLink";
import { PhoneBar } from "@aihot/web/components/shell/PhoneBar";
import { IntentLink } from "@aihot/web/components/ui/IntentLink";
import { Figure } from "@aihot/web/components/ui/Figure";
import type { Screen } from "@aihot/web/components/shell/screens";
import { cachedPage, loadOr404, pageHeaders } from "@aihot/web/lib/api.server";
import { pageMeta } from "@aihot/web/lib/seo";
import type { ResearchPage } from "../hot.ts";
import { RelationMap } from "./RelationMap.tsx";
import { DossierLayout, FIGURE, Hero, Peers, Sources, StandingCard, Tile, Tiles } from "./dossier-ui.tsx";

export const handle: Screen = { home: "featured" };
export { pageHeaders as headers };

export async function loader({ params, request }: { params: { kind?: string; id?: string }; request: Request }) {
  const kind = params.kind ?? "";
  const id = params.id ?? "";
  if (!/^(?:models|papers)$/.test(kind) || !/^[a-z0-9-]+$/.test(id)) throw data({ message: "not_found" }, { status: 404 });
  return cachedPage(300, await loadOr404<ResearchPage>(`/api/ai4s-hot/${kind}/${id}`, { signal: request.signal }));
}

export function meta({ data: page, params }: { data?: ResearchPage; params: { kind?: string; id?: string } }) {
  return pageMeta({
    locale: "zh",
    title: page ? `${page.name} 的${page.kind === "model" ? "模型" : "论文"}档案` : "研究档案",
    description: page?.intro || page?.sections[0]?.body || page?.kicker || "热点榜上的模型和论文",
    path: `/hot/${params.kind ?? ""}/${params.id ?? ""}`,
  });
}

/** 模型近五年每年被引用多少次；今年没过完，深色是到今天的数，淡色是按天数折算的全年。 */
function Trend({ page }: { page: ResearchPage }) {
  const top = Math.max(0, ...(page.trend ?? []).map((item) => Math.max(item.count, item.projected ?? 0)));
  if (!page.trend?.length || !top) return null;
  const height = (value: number) => `${Math.max(3, (value / top) * 100)}%`;
  const projected = page.trend.at(-1)?.projected;
  return (
    <Tile title="每年被引用" wide note={projected !== undefined ? `今年还没过完：深色是到今天的数，淡色是按已过的天数折算的全年，约 ${projected.toLocaleString("zh-CN")} 次。` : undefined}>
      <ol className="flex items-end gap-3">
        {page.trend.map((item) => (
          <li key={item.year} className="flex min-w-0 flex-1 flex-col items-center gap-1">
            <span className="num text-ui-caption text-ink-3">{item.count.toLocaleString("zh-CN")}</span>
            <span className="relative flex h-24 w-full max-w-9 items-end">
              {item.projected !== undefined && <span className="absolute bottom-0 w-full rounded-control bg-accent/25" style={{ height: height(item.projected) }} />}
              <span className="relative w-full rounded-control bg-accent" style={{ height: height(item.count) }} />
            </span>
            <span className="num text-center text-ui-caption text-ink-4">{item.projected !== undefined ? `${item.year} 至今` : item.year}</span>
          </li>
        ))}
      </ol>
    </Tile>
  );
}

export default function ResearchDossier() {
  const page = useLoaderData<typeof loader>() as ResearchPage;
  const [cover, ...figures] = page.figures;
  const relations = page.relations;
  return (
    <article className="min-w-0 pb-10">
      <PhoneBar back={{ to: "/hot", label: "热点榜" }} title={page.name} />
      <BackLink to="/hot" label="热点榜" showPrevious={false} />
      <DossierLayout
        main={(
          <>
            <Hero
              standing={page.standing}
              kicker={page.kicker}
              title={page.name}
              original={page.original}
              intro={page.intro}
              facts={page.facts}
              media={cover && <Figure key={cover.src} src={cover.src} caption={cover.caption} eager className={FIGURE} />}
            />
            <Tiles>
              <Trend page={page} />
              {page.sections.map((section) => (
                <Tile key={section.title} title={section.title} wide={section.body.length > 140}>
                  <p className="whitespace-pre-wrap">{section.body}</p>
                </Tile>
              ))}
            </Tiles>
            {relations.nodes.length > 1 && (
              <Tile title="来龙去脉" note={page.kind === "model" ? "模型谱系来自收录时的整理；论文之间按参考文献对，参考文献里有才算引用。" : "按参考文献对出来的：参考文献里有，才算引用。"}>
                <RelationMap relations={relations} upTitle={page.kind === "model" ? "它建立在" : "它引用了榜上的"} downTitle={page.kind === "model" ? "用到它的" : "引用它的"} />
                {relations.more.length > 0 && (
                  <p className="mt-2 text-ui-label text-ink-3">
                    图里放不下的还有 {relations.more.length} 条：
                    {relations.more.map((link, index) => (
                      <span key={link.href ?? link.name}>
                        {index > 0 && "、"}
                        {link.href ? <IntentLink to={link.href} className="underline decoration-line underline-offset-2">{link.name}</IntentLink> : link.name}
                      </span>
                    ))}
                  </p>
                )}
              </Tile>
            )}
            {figures.length > 0 && (
              <Tile title="原文的图">
                <div className="grid gap-3 md:grid-cols-2">
                  {figures.map((figure) => (
                    <Figure key={figure.src} src={figure.src} caption={figure.caption} className={FIGURE} />
                  ))}
                </div>
              </Tile>
            )}
          </>
        )}
        side={(
          <>
            {page.standing && <StandingCard standing={page.standing} />}
            {page.standing && <Peers standing={page.standing} />}
            <Sources links={page.links} />
          </>
        )}
      />
    </article>
  );
}
