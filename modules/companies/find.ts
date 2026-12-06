import { COMPANIES } from "@aihot/industry/companies";
import { sql } from "@aihot/backend/db";
import { beijingDate } from "@aihot/contracts/time";
import { displayName, LIST_LIMIT } from "./drugs.ts";
import { modelList, yearAgo } from "./hot.ts";

export interface DossierHit { kind: "drug" | "model" | "paper"; name: string; href: string; kicker: string }

const norm = (text: string) => text.toLowerCase().replace(/[\s\-_·・.,:;'"()（）]/g, "");

/** 0 是名字或别名完全一样，1 是开头一样，2 是包含；对不上是 null。 */
export function matchRank(q: string, names: readonly string[]): number | null {
  const want = norm(q);
  if (want.length < 2) return null;
  let best: number | null = null;
  for (const name of names) {
    const have = norm(name);
    const rank = !have ? null : have === want ? 0 : have.startsWith(want) ? 1 : have.includes(want) ? 2 : null;
    if (rank !== null && (best === null || rank < best)) best = rank;
  }
  return best;
}

/** 搜索结果页上面的「档案」：药按名字和别名，模型按名字，论文按中英文题目和 PMID。对得越准越靠前，同样准的药、模型、论文依次排。 */
export async function findDossiers(q: string, limit = 5): Promise<DossierHit[]> {
  const hits: Array<DossierHit & { rank: number; order: number }> = [];
  const add = (hit: DossierHit, names: readonly string[]) => {
    const rank = matchRank(q, names);
    if (rank !== null) hits.push({ ...hit, rank, order: hits.length });
  };
  const pipes = await sql<{ slug: string; drugs: Array<{ key?: string; name: string; aliases?: string[]; phase?: number }> | null }[]>`SELECT slug, drugs FROM company_pipeline`;
  for (const pipe of pipes) {
    const company = COMPANIES.find((item) => item.id === pipe.slug)?.name ?? pipe.slug;
    for (const drug of (pipe.drugs ?? []).slice(0, LIST_LIMIT)) {
      if (!drug.key) continue;
      add({ kind: "drug", name: displayName(drug.name), href: `/topics/${pipe.slug}/drugs/${encodeURIComponent(drug.key)}`, kicker: [company, drug.phase ? `${drug.phase} 期` : ""].filter(Boolean).join(" · ") },
        [drug.name, drug.key, ...(drug.aliases ?? [])]);
    }
  }
  for (const model of modelList()) {
    add({ kind: "model", name: model.name, href: `/hot/models/${model.id}`, kicker: [model.org, model.field].filter(Boolean).join(" · ") }, [model.name, model.id]);
  }
  const papers = await sql<{ id: string; title: string; journal: string; published: string; zh_title: string | null }[]>`
    SELECT id, title, journal, published, zh->>'title' AS zh_title FROM hot_papers
    WHERE (zh->>'relevant')::boolean AND published >= ${yearAgo(beijingDate(new Date()))}`;
  for (const paper of papers) {
    add({ kind: "paper", name: paper.zh_title || paper.title, href: `/hot/papers/${paper.id}`, kicker: [paper.journal, paper.published.slice(0, 7)].filter(Boolean).join(" · ") },
      [paper.zh_title ?? "", paper.title, paper.id]);
  }
  return hits.sort((a, b) => a.rank - b.rank || a.order - b.order).slice(0, limit).map(({ rank: _rank, order: _order, ...hit }) => hit);
}
