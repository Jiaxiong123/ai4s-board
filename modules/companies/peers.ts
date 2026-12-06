import { COMPANIES } from "@aihot/industry/companies";
import { sql } from "@aihot/backend/db";
import { displayName, LIST_LIMIT } from "./drugs.ts";

/** 档案页右栏的一条：药名、公司、期别、适应症、疗效（解读里写了才有）。 */
export interface DrugPeer { name: string; href: string; company: string; phase: number; condition: string; effect: string }
export interface DrugNeighbors { sameCompany: DrugPeer[]; rivals: DrugPeer[] }

export interface DrugEntry extends DrugPeer { slug: string; key: string; conditions: string[] }

const SHOWN = 6;
/** 配对时不看的修饰词，和太笼统、配不出竞品的适应症。 */
const QUALIFIER = /\b(?:advanced|metastatic|recurrent|refractory|relapsed|unresectable|locally|previously treated|moderate(?:ly)?|severe|to|and|or|adult|pediatric|participants with|patients with)\b/g;
const GENERIC = new Set(["solid tumor", "solid tumors", "solid tumour", "solid tumours", "neoplasms", "neoplasm", "cancer", "tumor", "tumors", "healthy", "healthy volunteers", "healthy participants", "healthy subjects", "malignancies", "hematologic malignancies"]);

/** 「Advanced Hepatocellular Carcinoma」→「hepatocellular carcinoma」；太笼统的给空。 */
export function conditionKey(condition: string): string {
  const key = condition.toLowerCase().replace(/\([^)]*\)/g, " ").replace(QUALIFIER, " ").replace(/[^a-z0-9+/ -]/g, " ").replace(/\s+/g, " ").trim();
  return GENERIC.has(key) || key.length < 4 ? "" : key;
}

let cache: { at: number; entries: DrugEntry[] } | null = null;

/** 所有公司页上列出的药，一小时重算一次。 */
async function entries(): Promise<DrugEntry[]> {
  if (cache && Date.now() - cache.at < 3_600_000) return cache.entries;
  const pipes = await sql<{ slug: string; drugs: Array<{ key?: string; name: string; phase?: number; conditions?: string[] }> | null }[]>`SELECT slug, drugs FROM company_pipeline`;
  const briefs = new Map((await sql<{ id: string; effect: string | null; indications: Array<{ en: string; zh: string }> | null }[]>`
    SELECT slug || ':' || drug_key AS id, sections->>'effect' AS effect, sections->'indications' AS indications FROM company_briefs`).map((row) => [row.id, row]));
  const list = pipes.flatMap((pipe) => {
    const company = COMPANIES.find((item) => item.id === pipe.slug)?.name ?? pipe.slug;
    return (pipe.drugs ?? []).slice(0, LIST_LIMIT).flatMap((drug): DrugEntry[] => {
      if (!drug.key) return [];
      const brief = briefs.get(`${pipe.slug}:${drug.key}`);
      const conditions = drug.conditions ?? [];
      const zh = brief?.indications?.find((item) => conditions.some((condition) => conditionKey(condition) === conditionKey(item.en)))?.zh ?? brief?.indications?.[0]?.zh;
      return [{
        slug: pipe.slug, key: drug.key, conditions,
        name: displayName(drug.name), href: `/topics/${pipe.slug}/drugs/${encodeURIComponent(drug.key)}`,
        company, phase: drug.phase ?? 0, condition: zh || conditions[0] || "", effect: brief?.effect ?? "",
      }];
    });
  });
  cache = { at: Date.now(), entries: list };
  return list;
}

const view = ({ slug: _slug, key: _key, conditions: _conditions, ...peer }: DrugEntry): DrugPeer => peer;

/** 同公司的其他药，按期别排；同适应症、同期别的别家药，共同适应症多的在前。 */
export function neighborsOf(list: readonly DrugEntry[], slug: string, key: string): DrugNeighbors {
  const self = list.find((entry) => entry.slug === slug && entry.key === key);
  if (!self) return { sameCompany: [], rivals: [] };
  const keys = new Set(self.conditions.map(conditionKey).filter(Boolean));
  const sameCompany = list.filter((entry) => entry.slug === slug && entry.key !== key).sort((a, b) => b.phase - a.phase).slice(0, SHOWN);
  // 共同的适应症越多越像竞品；同样多的，写了疗效的在前。适应症写成配上的那一个。
  const rivals = list
    .filter((entry) => entry.slug !== slug && entry.phase === self.phase)
    .map((entry) => {
      // 同一个适应症的几种写法只算一个。
      const shared = new Map<string, string>();
      for (const condition of entry.conditions) {
        const at = conditionKey(condition);
        if (keys.has(at) && !shared.has(at)) shared.set(at, condition.replace(/\s*\([^)]*\)/g, ""));
      }
      return { entry, shared: [...shared.values()] };
    })
    .filter(({ shared }) => shared.length > 0)
    .sort((a, b) => b.shared.length - a.shared.length || Number(!!b.entry.effect) - Number(!!a.entry.effect) || a.entry.name.localeCompare(b.entry.name))
    .slice(0, SHOWN)
    .map(({ entry, shared }) => ({ ...view(entry), condition: shared.slice(0, 2).join("、") }));
  return { sameCompany: sameCompany.map(view), rivals };
}

export async function drugNeighbors(slug: string, key: string): Promise<DrugNeighbors> {
  return neighborsOf(await entries(), slug, key);
}
