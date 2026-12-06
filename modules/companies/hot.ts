// 热点榜：药看对照试验的疗效，模型看近期被引用和使用，论文看近一年被引用。不数有多少家媒体报道。
import { readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { REPO_ROOT, config, modelCallsEnabled } from "@aihot/backend/config";
import { sql } from "@aihot/backend/db";
import { chatJson } from "@aihot/backend/providers/llm";
import { BudgetExceededError, ModelUnavailableError } from "@aihot/backend/providers/receipts";
import { beijingDate } from "@aihot/contracts/time";
import { room } from "./brief.ts";
import { LIST_LIMIT } from "./drugs.ts";
import { sha256 } from "@aihot/backend/lib/ids";
import { gateText, journalName, type Dossier } from "./facts.ts";
import { originOf } from "./origins.ts";
import { loadDossier } from "./page.ts";
import { fetchJson, hasPublisherFigures } from "./refresh.ts";
import { abstractFromIndex, paperFigures, pmcidOf, readme, readmeImage, readmeText, type Figure } from "./hot-media.ts";
import { proxiedImage } from "@aihot/backend/media/imgproxy";
import type { Catalyst } from "./catalyst.ts";
export type { Catalyst };

export interface HotFact { label: string; value: string; note: string }
export interface HotRow {
  name: string;
  href: string;
  kicker: string;
  facts: HotFact[];
  basis: string[];
  /** 0 到 100 分，scoreNote 写明分数从哪来。 */
  score: number;
  scoreNote: string;
  /** 方向：药是治疗领域，模型和论文是研究方向。 */
  direction: string;
  /** 一段中文总结，放在第一名的卡片里。 */
  summary?: string;
  /** 配图，已经走图片代理。 */
  image?: string;
  /** 没有原图的药，用疗效数字画一张「用药组对对照组」的图。 */
  compare?: EffectCompare;
  /** 和上一次存的名次比：正数是往前了几位，"new" 是新进前 30。没有上一次就没有这项。 */
  move?: number | "new";
  /** 模型近几年每年被引用多少次，今年是到今天为止。 */
  trend?: YearCount[];
  /** 对上了本机关注词里的哪几个。 */
  mine?: string[];
  /** 药的下一个看点：期别最高的那个试验，主要结果什么时候出。 */
  next?: Catalyst;
  /** 和另外两张榜的引用关系，一句话，比如「引用了榜上的模型：AlphaFold 2」。 */
  related?: string;
  /** 论文的发表日。 */
  date?: string;
}

/** projected 只在今年有：按已过天数折算的全年数。 */
export interface YearCount { year: number; count: number; projected?: number }

export interface EffectCompare { drug: { label: string; value: number; text: string }; control: { label: string; value: number; text: string } }

/** 「体重下降 24.2%」「48周，安慰剂组 -2.1%」→ 两根柱子。对照组没写数字、或用药组的数字找不到，就不画。 */
export function effectCompare(name: string, effect: { value: string; note: string }): EffectCompare | undefined {
  const num = (text: string) => Number(text.replace("−", "-"));
  const drug = /[+\-−]?\d+(?:\.\d+)?/.exec(effect.value);
  const control = /((?:安慰剂|对照|标准治疗|[\p{Script=Han}A-Za-z]{2,10})组?)\s*(?:为|是)?\s*([+\-−]?\d+(?:\.\d+)?)\s*(%|mL|kg|个月|月|周|分)?/u.exec(effect.note.split(/[，,]/).find((part) => /安慰剂|对照|组/.test(part) && /\d/.test(part)) ?? "");
  if (!drug || !control) return undefined;
  const unit = /%|mL|kg|个月|月|周/.exec(effect.value)?.[0] ?? "";
  return {
    drug: { label: name, value: Math.abs(num(drug[0])), text: effect.value },
    control: { label: control[1]!.replace(/组$/, "组"), value: Math.abs(num(control[2]!)), text: `${control[2]}${control[3] ?? unit}` },
  };
}
/** score 是这个方向分最高的 5 条相加，count 是一共几条。 */
export interface HotDirection { name: string; score: number; count: number; /** 比 since 那天多了几分。 */ change?: number }
/** rows 是全部候选，按分数排好；页面上默认只显示前 30。 */
export interface HotList {
  rows: HotRow[];
  directions: HotDirection[];
  /** 名次和方向热度都和这天比，最多往前 7 天。 */
  since?: string;
  /** 那天在前 30、现在掉出去了的。 */
  dropped?: Array<{ name: string; href: string; rank: number }>;
  /** 药物栏：接下来要出结果的，按日子排。 */
  upcoming?: Array<Catalyst & { name: string; href: string }>;
  /** 模型栏：还没上榜的新模型，等看板主人点「加入」或「不要」。 */
  candidates?: CandidateView[];
  /** 论文栏：近 90 天顶刊上的新论文，不看引用；why 是一句为什么排在前面。 */
  fresh?: Array<HotRow & { why: string }>;
}
/** 候选模型卡片：名单要的几样已经用免费模型填好，why 是为什么列出它。 */
export interface CandidateView { repo: string; name: string; org: string; field: string; does: string; buildsOn: string[]; why: string; href: string }
export interface HotBoard { drugs: HotList; models: HotList; papers: HotList; /** 今天最值得看的三件事，每张榜一件。 */ today: TodayPick[] }
/** why 是凭什么挑它，text 是一句话，都由程序照数字拼出来，不让模型写。 */
export interface TodayPick { kind: "drugs" | "models" | "papers"; name: string; href: string; why: string; text: string }

export const SHOW = 30;
/** 每天给论文写中文的次数上限：平时新上榜的每天没几篇；改了写法要把前 60 篇全部重写，留出两轮的量。 */
const PAPER_CAP = 120;
const PAPER_PROMPT = "hot-paper-2";
const MODEL_PROMPT = "hot-model-1";
const MODEL_CAP = 60;
const VERDICT_CAP = 150;
const VERDICT_PROMPT = "drug-verdict-2";

const logScale = (value: number, top: number) => Math.min(1, Math.log10(1 + Math.max(0, value)) / Math.log10(1 + top));

/** 分数从各项加起来；0 分的项不写。 */
function scored(parts: Array<[number, string]>): { score: number; scoreNote: string } {
  const kept = parts.map(([points, label]) => [Math.round(points), label] as const).filter(([points]) => points > 0);
  return { score: kept.reduce((sum, [points]) => sum + points, 0), scoreNote: kept.map(([points, label]) => `${label} ${points}`).join(" + ") };
}

/** 每个方向只算分最高的几条，十条平平的不会压过三条顶尖的。 */
const DIRECTION_TOP = 5;

/** 方向 → 这个方向分最高的 5 条相加、一共几条。rows 要先按分数排好。 */
function directionScores(rows: ReadonlyArray<{ direction: string; score: number }>): Map<string, { score: number; count: number }> {
  const groups = new Map<string, { score: number; count: number }>();
  for (const row of rows) {
    const group = groups.get(row.direction) ?? { score: 0, count: 0 };
    if (group.count < DIRECTION_TOP) group.score += row.score;
    group.count++;
    groups.set(row.direction, group);
  }
  return groups;
}

/** 按分数排好；方向热度看这个方向所有候选里分最高的 5 条，不只看上榜的。 */
export function listOf(rows: readonly HotRow[]): HotList {
  const sorted = [...rows].sort((a, b) => b.score - a.score);
  const directions = [...directionScores(sorted)].map(([name, group]) => ({ name, ...group }));
  return { rows: sorted, directions: directions.sort((a, b) => b.score - a.score) };
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

// ---------- 药物 ----------

export type Verdict = "better" | "similar" | "worse" | "uncontrolled";
const VERDICT_ZH: Record<Verdict, string> = { better: "好于对照", similar: "和对照差不多", worse: "不如对照", uncontrolled: "没有对照" };
/** 还没判断的药放在「没有对照」和「差不多」之间。 */
const VERDICT_POINTS: Record<Verdict, number> = { better: 40, uncontrolled: 20, similar: 5, worse: 0 };

/** 疗效比对照 40、随机对照 15、走到第几期 15、论文被引用 30（2000 次封顶），满分 100。 */
export function drugScore(item: { verdict: Verdict | null; randomized: boolean; cited: number; phase: number }): { score: number; scoreNote: string } {
  return scored([
    [item.verdict ? VERDICT_POINTS[item.verdict] : 15, item.verdict ? VERDICT_ZH[item.verdict] : "疗效待判断"],
    [item.randomized ? 15 : 0, "随机对照"],
    [item.phase >= 3 ? 15 : item.phase === 2 ? 8 : item.phase >= 1 ? 3 : 0, `${item.phase} 期`],
    [30 * logScale(item.cited, 2000), "被引用"],
  ]);
}

const AREAS: Array<[string, RegExp]> = [
  ["肿瘤", /癌|瘤|白血病|淋巴|骨髓|恶性|实体/],
  ["代谢与肥胖", /肥胖|超重|糖尿病|血糖|脂肪性肝|脂肪肝|代谢|血脂|胆固醇/],
  ["心血管与血液", /心|房颤|血栓|血管|高血压|脂蛋白|Lp|血友病|贫血|出血|镰状细胞/],
  ["免疫与炎症", /炎|皮炎|银屑|狼疮|肌无力|荨麻疹|免疫|鼻息肉|过敏|IgA|肾病|干燥综合征|多发性硬化/],
  ["神经与精神", /帕金森|阿尔茨海默|痴呆|偏头痛|神经|癫痫|抑郁|精神/],
  ["呼吸", /肺纤维化|哮喘|慢阻肺|阻塞性肺|咳嗽|支气管|呼吸/],
  ["感染与疫苗", /疫苗|病毒|感染|黄热病|球菌|流感|乙肝|HIV|RSV|水痘/],
];

/** 适应症归到治疗领域，先对上的算。 */
export function areaOf(indication: string): string {
  return AREAS.find(([, pattern]) => pattern.test(indication))?.[0] ?? "其他";
}

interface Picked { id: string; phase: number; dossier: Dossier; effect: HotFact; basis: string }

/** 公司页先显示的药里，有疗效数字的那些。 */
async function pickedDrugs(): Promise<Picked[]> {
  const pipes = await sql<{ slug: string; drugs: Array<{ key?: string; phase?: number }> }[]>`SELECT slug, drugs FROM company_pipeline`;
  const effects = await sql<{ id: string }[]>`
    SELECT slug || ':' || drug_key AS id FROM company_briefs WHERE coalesce(sections->>'effect', '') <> ''`;
  const withEffect = new Set(effects.map((row) => row.id));
  const out: Picked[] = [];
  for (const pipe of pipes) {
    for (const drug of (pipe.drugs ?? []).slice(0, LIST_LIMIT)) {
      if (!drug.key) continue;
      const id = `${pipe.slug}:${drug.key}`;
      if (!withEffect.has(id) && !originOf(pipe.slug, drug.key)?.brief?.effect) continue;
      const dossier = await loadDossier(pipe.slug, drug.key);
      const effect = dossier?.facts.find((fact) => fact.label === "疗效");
      if (!dossier || !effect) continue;
      out.push({ id, phase: drug.phase ?? 0, dossier, effect, basis: sha256(`${VERDICT_PROMPT}\n${effect.value}\n${effect.note}\n${dossier.summary ?? ""}`) });
    }
  }
  return out;
}

async function drugRows(words: Interests = NO_WORDS): Promise<HotRow[]> {
  const picked = await pickedDrugs();
  const cites = new Map((await sql<{ id: string; cited: number }[]>`
    SELECT slug || ':' || drug_key AS id, max(citations)::int AS cited FROM company_papers GROUP BY slug, drug_key`).map((row) => [row.id, row.cited ?? 0]));
  const verdicts = new Map((await sql<{ id: string; basis: string; verdict: Verdict }[]>`SELECT id, basis, verdict FROM hot_verdicts`).map((row) => [row.id, row]));
  return picked.map((item): HotRow => {
    const saved = verdicts.get(item.id);
    // 疗效说明里写明没有对照，就不信模型的判断。
    const verdict = NO_CONTROL.test(item.effect.note) ? "uncontrolled" : saved?.basis === item.basis ? saved.verdict : null;
    const randomized = item.dossier.facts.find((fact) => fact.label === "证据")?.value.startsWith("随机") ?? false;
    return {
      name: item.dossier.name,
      href: item.dossier.path,
      kicker: item.dossier.kicker,
      facts: item.dossier.facts.map((fact) => fact === item.effect && verdict ? { ...fact, label: `疗效 · ${VERDICT_ZH[verdict]}` } : fact),
      basis: [],
      ...drugScore({ verdict, randomized, cited: cites.get(item.id) ?? 0, phase: item.phase }),
      direction: areaOf(item.dossier.kicker.split(" · ")[1] ?? ""),
      summary: item.dossier.summary ?? item.dossier.intro ?? undefined,
      image: item.dossier.figures[0]?.src,
      compare: effectCompare(item.dossier.name, item.effect),
      next: item.dossier.ahead?.[0],
      mine: matchWords(words, [item.dossier.name, item.dossier.kicker, item.dossier.summary, ...item.dossier.facts.flatMap((fact) => [fact.value, fact.note])].join("\n")),
    };
  });
}

const NO_CONTROL = /无对照|没有对照|未设对照|单臂/;

const verdictForm = z.object({ verdict: z.enum(["better", "similar", "worse", "uncontrolled"]) });

/** 判断每个药比对照组好不好。疗效或总结变了才重判。 */
export async function writeVerdicts(): Promise<{ written: number; stopped: string | null }> {
  if (!modelCallsEnabled()) return { written: 0, stopped: "disabled" };
  const saved = new Map((await sql<{ id: string; basis: string }[]>`SELECT id, basis FROM hot_verdicts`).map((row) => [row.id, row.basis]));
  const system = readFileSync(path.join(REPO_ROOT, ".grok/skills/ai4s-dossier/dist/verdict-lite.md"), "utf8").trim();
  let written = 0;
  // 没判过的先判；已经判过、材料变了的算重写。
  const picked = (await pickedDrugs()).sort((a, b) => Number(saved.has(a.id)) - Number(saved.has(b.id)));
  for (const item of picked) {
    if (saved.get(item.id) === item.basis) continue;
    const rewrite = saved.has(item.id);
    if (!(await room("drug_verdict", VERDICT_CAP, rewrite))) return { written, stopped: rewrite ? "share" : "cap" };
    try {
      const result = await chatJson({
        model: "default",
        purpose: "drug_verdict",
        subject: item.id,
        promptVersion: VERDICT_PROMPT,
        system,
        user: [`疗效 ${item.effect.value}；${item.effect.note}`, item.dossier.summary ? `总结 ${item.dossier.summary}` : ""].filter(Boolean).join("\n"),
        schema: verdictForm,
        temperature: 0,
        maxTokens: 4_000,
      });
      await sql`INSERT INTO hot_verdicts (id, basis, verdict, written_at) VALUES (${item.id}, ${item.basis}, ${result.data.verdict}, now())
        ON CONFLICT (id) DO UPDATE SET basis = EXCLUDED.basis, verdict = EXCLUDED.verdict, written_at = now()`;
      written++;
    } catch (error) {
      if (error instanceof BudgetExceededError) return { written, stopped: "budget" };
      if (error instanceof ModelUnavailableError) return { written, stopped: "disabled" };
    }
  }
  return { written, stopped: null };
}

// ---------- 模型 ----------

const modelEntry = z.object({
  id: z.string(),
  name: z.string(),
  org: z.string().catch(""),
  does: z.string().catch(""),
  problem: z.string().catch(""),
  doi: z.string().catch(""),
  repo: z.string().nullable().catch(null),
  field: z.string().catch("其他"),
  buildsOn: z.array(z.object({ id: z.string().optional(), name: z.string().optional(), how: z.string().catch(""), url: z.string().catch("") })).catch([]),
  sources: z.array(z.string()).catch([]),
});
type ModelEntry = z.infer<typeof modelEntry>;

/** 看板主人在候选里点「加入」的模型，存在数据目录（Docker 下 API 和 worker 共用这个目录），不改仓库里的名单。
 * 这个文件由 candidates.ts 的 syncAddedModels 按库里的候选状态整份重写，库是准的。 */
export const ADDED_MODELS_FILE = path.join(config.dataDir, "ai-models.added.json");

function readModels(file: string): ModelEntry[] {
  try {
    const raw = JSON.parse(readFileSync(file, "utf8")) as unknown;
    return (Array.isArray(raw) ? raw : []).flatMap((item) => {
      const parsed = modelEntry.safeParse(item);
      return parsed.success ? [parsed.data] : [];
    });
  } catch {
    return [];
  }
}

/** industry/ai-models.json：查证过的模型名单。 */
export const curatedModels = () => readModels(path.join(REPO_ROOT, "industry/ai-models.json"));

/** 查证过的名单，加上候选里加入的。坏掉的条目跳过，不拖垮整页；同一个 id 以名单里的为准。 */
export function modelList(): ModelEntry[] {
  const listed = curatedModels();
  const ids = new Set(listed.map((model) => model.id));
  return [...listed, ...readModels(ADDED_MODELS_FILE).filter((model) => !ids.has(model.id))];
}

/** 年初几个月今年的数还少，就把去年也算上。 */
export function recentCitations(byYear: Record<string, number>, today: string): { label: string; count: number } {
  const year = Number(today.slice(0, 4));
  const early = Number(today.slice(5, 7)) <= 3;
  const count = (byYear[year] ?? 0) + (early ? byYear[year - 1] ?? 0 : 0);
  return { label: early ? "去年以来被引用" : "今年被引用", count };
}

export async function refreshModels(): Promise<number> {
  let done = 0;
  for (const model of modelList()) {
    let cited: number | null = null;
    let openalex: string | null = null;
    let byYear: Record<string, number> = {};
    if (model.doi) {
      const work = await fetchJson(`https://api.openalex.org/works/doi:${encodeURIComponent(model.doi)}?select=cited_by_count,counts_by_year,title,publication_year,abstract_inverted_index,ids,primary_location`, 3_000_000);
      if (work.ok) {
        const body = record(work.body);
        await saveModelDetail(model, {
          title: String(body.title ?? ""),
          journal: journalName(String(record(record(body.primary_location).source).display_name ?? "")),
          year: typeof body.publication_year === "number" ? body.publication_year : null,
          abstract: abstractFromIndex(body.abstract_inverted_index),
          pmcid: pmcidOf(record(body.ids).pmcid),
        });
        cited = typeof body.cited_by_count === "number" ? body.cited_by_count : null;
        openalex = workId(record(body.ids).openalex);
        byYear = Object.fromEntries((Array.isArray(body.counts_by_year) ? body.counts_by_year.map(record) : [])
          .filter((row) => typeof row.year === "number" && typeof row.cited_by_count === "number")
          .map((row) => [String(row.year), row.cited_by_count as number]));
      }
    }
    // 没有论文的模型（候选里加入的多半这样），详情只靠代码仓库说明文件，不然永远写不了解读。
    if (!model.doi && model.repo) await saveModelDetail(model, { title: "", journal: "", year: null, abstract: "", pmcid: null });
    let stars: number | null = null;
    if (model.repo && /^[\w.-]+\/[\w.-]+$/.test(model.repo)) {
      const repo = await fetchJson(`https://api.github.com/repos/${model.repo}`, 1_000_000);
      if (repo.ok && typeof record(repo.body).stargazers_count === "number") stars = record(repo.body).stargazers_count as number;
    }
    if (cited === null && stars === null) continue;
    await sql`INSERT INTO hot_models (id, cited, by_year, stars, work, fetched_at) VALUES (${model.id}, ${cited}, ${sql.json(byYear)}, ${stars}, ${openalex}, now())
      ON CONFLICT (id) DO UPDATE SET cited = coalesce(EXCLUDED.cited, hot_models.cited), work = coalesce(EXCLUDED.work, hot_models.work),
        by_year = CASE WHEN EXCLUDED.cited IS NULL THEN hot_models.by_year ELSE EXCLUDED.by_year END,
        stars = coalesce(EXCLUDED.stars, hot_models.stars), fetched_at = now()`;
    done++;
  }
  return done;
}

interface ModelDetail { title: string; journal: string; year: number | null; abstract: string; pmcid: string | null; figures: Figure[]; readme: string; image: string | null; zh: ModelZh | null }

/** 论文原图和说明文件只取一次；被引用这些每天更新。配图先用论文图，没有再用说明文件里的图。 */
async function saveModelDetail(model: ModelEntry, paper: Pick<ModelDetail, "title" | "journal" | "year" | "abstract" | "pmcid">) {
  const [old] = await sql<ModelDetail[]>`SELECT * FROM hot_model_details WHERE id = ${model.id}`;
  const figures = old?.figures.length ? old.figures : await paperFigures(paper.pmcid, [paper.journal, paper.year].filter(Boolean).join(" "), model.doi);
  let text = old?.readme ?? "";
  let image = old?.image ?? null;
  if (model.repo && (!text || (!figures.length && !image))) {
    const raw = await readme(model.repo);
    text = readmeText(raw) || text;
    image = readmeImage(raw, model.repo) ?? image;
  }
  await sql`INSERT INTO hot_model_details (id, title, journal, year, abstract, pmcid, figures, readme, image, zh, fetched_at)
    VALUES (${model.id}, ${paper.title}, ${paper.journal}, ${paper.year}, ${paper.abstract}, ${paper.pmcid}, ${sql.json(figures as never)}, ${text}, ${figures[0]?.url ?? image}, ${old?.zh ? sql.json(old.zh as never) : null}, now())
    ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title, journal = EXCLUDED.journal, year = EXCLUDED.year, abstract = EXCLUDED.abstract,
      pmcid = EXCLUDED.pmcid, figures = EXCLUDED.figures, readme = EXCLUDED.readme, image = EXCLUDED.image, fetched_at = now()`;
}

const modelForm = z.object({
  intro: z.string().catch(""),
  what: z.string().catch(""),
  innovation: z.string().catch(""),
  result: z.string().catch(""),
  uses: z.string().catch(""),
  limits: z.string().catch(""),
  figures: z.array(z.string()).catch([]),
});
export interface ModelZh { hash: string; intro: string; what: string; innovation: string; result: string; uses: string; limits: string; figures: string[] }

/** 一段一段把关；图注个数对不上就全不要，免得张冠李戴。 */
function checkedText<T extends Record<string, unknown>>(data: T, material: string, captions: number): Record<string, string> & { figures: string[] } {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(data)) if (typeof value === "string") out[key] = gateText(value.trim(), material).replace(/[；]$/, "");
  const figures = Array.isArray(data.figures) && data.figures.length === captions ? data.figures.map((caption) => gateText(String(caption).trim(), material).replace(/[。；]$/, "")) : [];
  return Object.assign(out, { figures });
}

export function modelMaterial(model: ModelEntry, detail: ModelDetail): string {
  return [
    `模型 ${model.name}`,
    `机构 ${model.org}`,
    detail.title ? `论文 ${detail.title}，${detail.journal} ${detail.year ?? ""}` : "",
    detail.abstract ? `摘要 ${detail.abstract}` : "",
    detail.readme ? `说明文件\n${detail.readme}` : "",
    ...detail.figures.map((figure) => `图 ${figure.caption}`),
  ].filter(Boolean).join("\n");
}

/** 每个模型调用一次，写详情页的中文。材料和写法都没变就不重写。 */
export async function writeModels(): Promise<{ written: number; stopped: string | null }> {
  if (!modelCallsEnabled()) return { written: 0, stopped: "disabled" };
  const details = new Map((await sql<(ModelDetail & { id: string })[]>`SELECT * FROM hot_model_details`).map((row) => [row.id, row]));
  const system = readFileSync(path.join(REPO_ROOT, ".grok/skills/ai4s-dossier/dist/model-lite.md"), "utf8").trim();
  let written = 0;
  // 没写过的先写，重写排在后面。
  const models = modelList().sort((a, b) => Number(!!details.get(a.id)?.zh) - Number(!!details.get(b.id)?.zh));
  for (const model of models) {
    const detail = details.get(model.id);
    if (!detail || (!detail.abstract && !detail.readme)) continue;
    const material = modelMaterial(model, detail);
    const hash = sha256(`${MODEL_PROMPT}\n${material}`);
    if (detail.zh?.hash === hash) continue;
    const rewrite = !!detail.zh;
    if (!(await room("hot_model", MODEL_CAP, rewrite))) return { written, stopped: rewrite ? "share" : "cap" };
    try {
      const result = await chatJson({ model: "default", purpose: "hot_model", subject: model.id, promptVersion: MODEL_PROMPT, system, user: material, schema: modelForm, temperature: 0, maxTokens: 8_000 });
      const zh = { ...checkedText(result.data, material, detail.figures.length), hash } as unknown as ModelZh;
      if (!zh.intro && !zh.what) continue;
      await sql`UPDATE hot_model_details SET zh = ${sql.json(zh as never)} WHERE id = ${model.id}`;
      written++;
    } catch (error) {
      if (error instanceof BudgetExceededError) return { written, stopped: "budget" };
      if (error instanceof ModelUnavailableError) return { written, stopped: "disabled" };
    }
  }
  return { written, stopped: null };
}

// ---------- 三张榜之间的引用关系 ----------

/** OpenAlex 的作品号，「https://openalex.org/W123」→「W123」。 */
const workId = (url: unknown) => /W\d+$/.exec(String(url ?? ""))?.[0] ?? null;

/** 每篇热门论文的参考文献，一月取一次。参考文献里有模型的原文，就算这篇用到或比较了这个模型。 */
export async function refreshPaperRefs(): Promise<number> {
  const rows = await sql<{ id: string; doi: string }[]>`
    SELECT p.id, p.doi FROM hot_papers p LEFT JOIN hot_paper_refs r ON r.id = p.id
    WHERE p.doi <> '' AND (r.id IS NULL OR r.fetched_at < now() - interval '30 days')`;
  let done = 0;
  for (const row of rows) {
    const got = await fetchJson(`https://api.openalex.org/works/doi:${encodeURIComponent(row.doi)}?select=id,referenced_works`, 1_000_000);
    if (!got.ok) continue;
    const body = record(got.body);
    const refs = (Array.isArray(body.referenced_works) ? body.referenced_works : []).map(workId).filter((id): id is string => !!id);
    await sql`INSERT INTO hot_paper_refs (id, work, refs, fetched_at) VALUES (${row.id}, ${workId(body.id)}, ${sql.json(refs)}, now())
      ON CONFLICT (id) DO UPDATE SET work = EXCLUDED.work, refs = EXCLUDED.refs, fetched_at = now()`;
    done++;
  }
  return done;
}

export interface CitationGraph {
  /** 论文 → 它引用的模型、引用的榜上论文。 */
  models: Map<string, string[]>;
  papers: Map<string, string[]>;
  /** 模型或论文 → 引用它的榜上论文。 */
  citedBy: Map<string, string[]>;
}

/** 只用作品号对，不猜名字。citedBy 的键：模型用模型 id，论文用论文 id。 */
export function graphOf(papers: ReadonlyArray<{ id: string; work: string | null; refs: string[] }>, models: ReadonlyArray<{ id: string; work: string | null }>): CitationGraph {
  const modelOf = new Map(models.flatMap((model) => model.work ? [[model.work, model.id] as const] : []));
  const paperOf = new Map(papers.flatMap((paper) => paper.work ? [[paper.work, paper.id] as const] : []));
  const graph: CitationGraph = { models: new Map(), papers: new Map(), citedBy: new Map() };
  const add = (map: Map<string, string[]>, key: string, value: string) => {
    const list = map.get(key) ?? [];
    if (!list.includes(value)) map.set(key, [...list, value]);
  };
  for (const paper of papers) {
    for (const ref of paper.refs) {
      const model = modelOf.get(ref);
      const cited = paperOf.get(ref);
      if (model) { add(graph.models, paper.id, model); add(graph.citedBy, model, paper.id); }
      if (cited && cited !== paper.id) { add(graph.papers, paper.id, cited); add(graph.citedBy, cited, paper.id); }
    }
  }
  return graph;
}

/** 只连近一年、和 AI 做生物医学有关的论文，也就是榜上显示的那些。 */
export async function citationGraph(): Promise<CitationGraph> {
  const from = yearAgo(beijingDate(new Date()));
  const papers = await sql<{ id: string; work: string | null; refs: string[] }[]>`
    SELECT r.id, r.work, r.refs FROM hot_paper_refs r JOIN hot_papers p ON p.id = r.id
    WHERE p.published >= ${from} AND (p.zh->>'relevant')::boolean`;
  const models = await sql<{ id: string; work: string | null }[]>`SELECT id, work FROM hot_models`;
  return graphOf(papers, models);
}

async function modelRows(words: Interests = NO_WORDS): Promise<HotRow[]> {
  const list = modelList();
  const stats = new Map((await sql<{ id: string; cited: number | null; by_year: Record<string, number>; stars: number | null }[]>`
    SELECT id, cited, by_year, stars FROM hot_models`).map((row) => [row.id, row]));
  const details = new Map((await sql<{ id: string; image: string | null; zh: ModelZh | null }[]>`SELECT id, image, zh FROM hot_model_details`).map((row) => [row.id, row]));
  const today = beijingDate(new Date());
  const names = new Map(list.map((model) => [model.id, model.name]));
  const graph = await citationGraph();
  return list.flatMap((model) => {
    const stat = stats.get(model.id);
    const detail = details.get(model.id);
    if (!stat) return [];
    const recent = recentCitations(stat.by_year ?? {}, today);
    const growth = citationGrowth(stat.by_year ?? {}, today);
    const facts: HotFact[] = [];
    if (stat.cited !== null) {
      const pace = growth === null ? "" : ` · 比去年${growth >= 0 ? "多" : "少"} ${Math.abs(Math.round(growth * 100))}%`;
      facts.push({ label: recent.label, value: `${recent.count.toLocaleString("zh-CN")} 次`, note: `累计 ${stat.cited.toLocaleString("zh-CN")}${pace}` });
    }
    if (stat.stars !== null) facts.push({ label: "使用热度", value: `${stat.stars.toLocaleString("zh-CN")} 收藏`, note: "GitHub" });
    if (model.problem) facts.push({ label: "解决的问题", value: model.problem, note: "" });
    const basis = model.buildsOn.flatMap((item) => {
      const name = (item.id && names.get(item.id)) || item.name;
      return name ? [name] : [];
    });
    return [{
      name: model.name,
      href: `/hot/models/${model.id}`,
      kicker: [model.org, model.does].filter(Boolean).join(" · "),
      facts,
      basis,
      ...modelScore(recent.count, growth, stat.stars),
      direction: model.field,
      summary: plainZh(detail?.zh?.intro ?? "") || undefined,
      image: proxiedImage(detail?.image, "reading") ?? undefined,
      trend: stat.cited === null ? undefined : yearTrend(stat.by_year ?? {}, today),
      related: graph.citedBy.get(model.id)?.length ? `榜上 ${graph.citedBy.get(model.id)!.length} 篇近一年的论文引用了它` : undefined,
      mine: matchWords(words, [model.name, model.org, model.does, model.problem, model.field, detail?.zh?.intro].join("\n")),
    }];
  });
}

/** 今年过了几成；头 60 天数太少，折算不可信，返回 null。 */
function yearShare(today: string): number | null {
  const day = (Date.parse(today) - Date.parse(`${today.slice(0, 4)}-01-01`)) / 86_400_000 + 1;
  return day < 60 ? null : Math.min(1, day / 365);
}

/** 最近 5 年每年被引用多少次，没有数的年份算 0。今年按已过天数折算全年；年初头 60 天不画今年，免得像在下跌。 */
export function yearTrend(byYear: Record<string, number>, today: string): YearCount[] {
  const year = Number(today.slice(0, 4));
  const share = yearShare(today);
  const last = share === null ? year - 1 : year;
  return [4, 3, 2, 1, 0].map((back) => {
    const item: YearCount = { year: last - back, count: byYear[last - back] ?? 0 };
    if (item.year === year && share !== null && share < 1) item.projected = Math.round(item.count / share);
    return item;
  });
}

/** 被引用比去年多了几成（0.35 是多 35%）：今年按天数折算全年再比。年初头 60 天拿去年比前年。两年里有一年不到 100 次就不算。 */
export function citationGrowth(byYear: Record<string, number>, today: string): number | null {
  const year = Number(today.slice(0, 4));
  const share = yearShare(today);
  const [now, before] = share === null ? [byYear[year - 1] ?? 0, byYear[year - 2] ?? 0] : [(byYear[year] ?? 0) / share, byYear[year - 1] ?? 0];
  return now < 100 || before < 100 ? null : now / before - 1;
}

/** 近期被引用 40（1.5 万次封顶）、增速 30（比去年多 300% 满分，按对数算）、GitHub 收藏 30（2 万封顶），满分 100。热点榜看势头，老牌模型光靠总量拿不满。 */
export function modelScore(cited: number, growth: number | null, stars: number | null): { score: number; scoreNote: string } {
  return scored([
    [40 * logScale(cited, 15_000), "被引用"],
    [30 * logScale(100 * (growth ?? 0), 300), "增速"],
    [30 * logScale(stars ?? 0, 20_000), "收藏"],
  ]);
}

// ---------- 论文 ----------

/** 近一年、用 AI 做生物医学的期刊论文，按被引用排。预印本、综述、述评不要。 */
/** 一年前的同一天；闰日退到 2 月 28 日。 */
export function yearAgo(today: string): string {
  const date = new Date(`${today}T00:00:00Z`);
  date.setUTCFullYear(date.getUTCFullYear() - 1);
  if (date.getUTCMonth() !== Number(today.slice(5, 7)) - 1) date.setUTCDate(0);
  return date.toISOString().slice(0, 10);
}

export function paperQuery(today: string): string {
  const from = yearAgo(today);
  const words = ["deep learning", "machine learning", "artificial intelligence", "language model", "foundation model", "neural network", "generative", "AI"];
  return `(${words.map((word) => `TITLE:"${word}"`).join(" OR ")}) AND FIRST_PDATE:[${from} TO ${today}] AND SRC:MED`
    + ` AND NOT PUB_TYPE:"review" AND NOT PUB_TYPE:"editorial" AND NOT PUB_TYPE:"comment" AND NOT PUB_TYPE:"systematic-review"`;
}

const NOT_RESEARCH = /\b(?:review|meta-analysis|survey|perspective|commentary|viewpoint|guideline|consensus)\b/i;

/** 近 90 天新发表只看这些刊，按 ISSN 认。1 是综合和医学顶刊，2 是各领域的顶刊。 */
const TOP_JOURNALS: Record<string, 1 | 2> = {
  "0028-0836": 1, "0036-8075": 1, "0092-8674": 1, "0028-4793": 1, "0140-6736": 1, "1078-8956": 1, "1087-0156": 1,
  "2836-9386": 2, "1548-7091": 2, "2522-5839": 2, "2662-8457": 2, "1061-4036": 2, "2589-7500": 2, "2398-6352": 2,
};
export const FRESH_DAYS = 90;
/** 新发表每天最多新写几篇解读，算在 PAPER_CAP 里。 */
const FRESH_WRITE = 20;

/** 新论文还没有引用，不按引用取：近 90 天、上面这些刊、题目里有 AI 的，全取回来。 */
export function freshQuery(today: string): string {
  const words = ["deep learning", "machine learning", "artificial intelligence", "language model", "foundation model", "neural network", "generative", "AI"];
  return `(${words.map((word) => `TITLE:"${word}"`).join(" OR ")}) AND FIRST_PDATE:[${daysBefore(today, FRESH_DAYS)} TO ${today}] AND SRC:MED`
    + ` AND (${Object.keys(TOP_JOURNALS).map((issn) => `ISSN:"${issn}"`).join(" OR ")})`
    + ["review", "editorial", "comment", "systematic-review", "letter", "news"].map((type) => ` AND NOT PUB_TYPE:"${type}"`).join("");
}

function tierOf(item: Record<string, unknown>): number | null {
  const journal = record(record(item.journalInfo).journal);
  return TOP_JOURNALS[String(journal.issn ?? "")] ?? TOP_JOURNALS[String(journal.essn ?? "")] ?? null;
}

export async function refreshPapers(): Promise<number> {
  const today = beijingDate(new Date());
  return await savePapers({ pageSize: "60", sort: "CITED desc", query: paperQuery(today) })
    + await savePapers({ pageSize: "500", query: freshQuery(today) });
}

async function savePapers(search: Record<string, string>): Promise<number> {
  const url = `https://www.ebi.ac.uk/europepmc/webservices/rest/search?${new URLSearchParams({ format: "json", resultType: "core", ...search })}`;
  const got = await fetchJson(url, 30_000_000);
  if (!got.ok) return 0;
  const list = record(record(got.body).resultList).result;
  let saved = 0;
  for (const item of (Array.isArray(list) ? list : []).map(record)) {
    const id = String(item.pmid ?? "");
    const title = String(item.title ?? "").replace(/<[^>]+>/g, "").replace(/\.$/, "");
    const abstract = String(item.abstractText ?? "").replace(/<[^>]+>/g, "");
    const types = JSON.stringify(item.pubTypeList ?? "");
    if (!id || !title || !abstract || NOT_RESEARCH.test(title) || NOT_RESEARCH.test(types)) continue;
    const journal = journalName(String(record(record(item.journalInfo).journal).title ?? ""));
    await sql`INSERT INTO hot_papers (id, title, journal, published, doi, abstract, citations, tier, fetched_at)
      VALUES (${id}, ${title}, ${journal}, ${String(item.firstPublicationDate ?? "")}, ${String(item.doi ?? "")}, ${abstract}, ${Number(item.citedByCount) || 0}, ${tierOf(item)}, now())
      ON CONFLICT (id) DO UPDATE SET citations = EXCLUDED.citations, journal = EXCLUDED.journal, tier = EXCLUDED.tier, fetched_at = now()`;
    const [media] = await sql<{ figures: Figure[] }[]>`SELECT figures FROM hot_paper_media WHERE id = ${id}`;
    if (!media?.figures.length) {
      // 只有开放获取的论文才拿得到原图。
      const pmcid = item.isOpenAccess === "Y" ? pmcidOf(item.pmcid) : null;
      if (media && !pmcid && !hasPublisherFigures(String(item.doi ?? ""))) { saved++; continue; }
      const figures = await paperFigures(pmcid, `${journal} ${String(item.firstPublicationDate ?? "").slice(0, 4)}`, String(item.doi ?? ""));
      await sql`INSERT INTO hot_paper_media (id, authors, pmcid, figures, fetched_at)
        VALUES (${id}, ${String(item.authorString ?? "")}, ${pmcid}, ${sql.json(figures as never)}, now())
        ON CONFLICT (id) DO UPDATE SET figures = EXCLUDED.figures, fetched_at = now()`;
    }
    saved++;
  }
  return saved;
}

const paperForm = z.object({
  relevant: z.preprocess((value) => value === true || value === "true", z.boolean()),
  title: z.string().catch(""),
  problem: z.string().catch(""),
  problemNote: z.string().catch(""),
  evidence: z.string().catch(""),
  evidenceNote: z.string().catch(""),
  method: z.string().catch(""),
  result: z.string().catch(""),
  limits: z.string().catch(""),
  figures: z.array(z.string()).catch([]),
});
export interface PaperZh {
  relevant: boolean; title: string; problem: string; problemNote: string; evidence: string; evidenceNote: string;
  method?: string; result?: string; limits?: string; figures?: string[]; hash?: string;
}

/** 每个字段单独把关：编了数字或英文词的字段整条去掉。 */
export function checkedPaper(data: z.infer<typeof paperForm>, material: string, captions = 0): PaperZh {
  const clean = (text: string) => gateText(text.trim(), material).replace(/[。；]$/, "");
  const prose = (text: string) => gateText(text.trim(), material);
  const problem = clean(data.problem);
  const evidence = clean(data.evidence);
  return {
    relevant: data.relevant,
    title: clean(data.title),
    problem,
    problemNote: problem ? clean(data.problemNote) : "",
    evidence,
    evidenceNote: evidence ? clean(data.evidenceNote) : "",
    method: prose(data.method),
    result: prose(data.result),
    limits: prose(data.limits),
    figures: data.figures.length === captions ? data.figures.map(clean) : [],
  };
}

export function paperMaterial(paper: { title: string; journal: string; abstract: string }, figures: readonly Figure[]): string {
  return [paper.title, paper.journal, paper.abstract, ...figures.map((figure) => `图 ${figure.caption}`)].join("\n");
}

function paperSystem(): string {
  return readFileSync(path.join(REPO_ROOT, ".grok/skills/ai4s-dossier/dist/paper-lite.md"), "utf8").trim();
}

export async function writePapers(): Promise<{ written: number; stopped: string | null }> {
  if (!modelCallsEnabled()) return { written: 0, stopped: "disabled" };
  const from = yearAgo(beijingDate(new Date()));
  const todo = await sql<{ id: string; title: string; journal: string; abstract: string; zh: PaperZh | null; figures: Figure[] | null }[]>`
    SELECT p.id, p.title, p.journal, p.abstract, p.zh, m.figures FROM hot_papers p LEFT JOIN hot_paper_media m ON m.id = p.id
    WHERE p.published >= ${from} AND (p.zh IS NULL OR (p.zh->>'relevant')::boolean) ORDER BY p.citations DESC LIMIT 60`;
  const hashOf = (paper: typeof todo[number]) => sha256(`${PAPER_PROMPT}\n${paperMaterial(paper, paper.figures ?? [])}`);
  // 新发表的按新闻源报道、期刊、新近排，每天只补最前面的 FRESH_WRITE 篇。
  const today = beijingDate(new Date());
  const fresh = await sql<Array<typeof todo[number] & { doi: string; tier: number; published: string }>>`
    SELECT p.id, p.title, p.journal, p.abstract, p.zh, p.doi, p.tier, p.published, m.figures FROM hot_papers p LEFT JOIN hot_paper_media m ON m.id = p.id
    WHERE p.tier IS NOT NULL AND p.published >= ${daysBefore(today, FRESH_DAYS)} AND (p.zh IS NULL OR (p.zh->>'relevant')::boolean)`;
  const mentions = await mentionsOf(fresh.map((paper) => paper.doi));
  const seen = new Set(todo.map((paper) => paper.id));
  const freshTodo = fresh
    .filter((paper) => !seen.has(paper.id) && paper.zh?.hash !== hashOf(paper))
    .sort((a, b) => freshScore(mentions.get(b.doi.toLowerCase()) ?? 0, b.tier, b.published, today).score - freshScore(mentions.get(a.doi.toLowerCase()) ?? 0, a.tier, a.published, today).score)
    .slice(0, FRESH_WRITE);
  let written = 0;
  // 没写过的先写（榜上的在前，新发表的在后），重写排在最后。
  const queue = [...todo, ...freshTodo].sort((a, b) => Number(!!a.zh) - Number(!!b.zh));
  for (const paper of queue) {
    const figures = paper.figures ?? [];
    const material = paperMaterial(paper, figures);
    const hash = hashOf(paper);
    if (paper.zh?.hash === hash) continue;
    const rewrite = !!paper.zh;
    if (!(await room("hot_paper", PAPER_CAP, rewrite))) return { written, stopped: rewrite ? "share" : "cap" };
    try {
      const result = await chatJson({
        model: "default",
        purpose: "hot_paper",
        subject: paper.id,
        promptVersion: PAPER_PROMPT,
        system: paperSystem(),
        user: material,
        schema: paperForm,
        temperature: 0,
        maxTokens: 8_000,
      });
      const zh = { ...checkedPaper(result.data, material, figures.length), hash };
      if (zh.relevant && !zh.title) continue;
      await sql`UPDATE hot_papers SET zh = ${sql.json(zh as never)} WHERE id = ${paper.id}`;
      written++;
    } catch (error) {
      if (error instanceof BudgetExceededError) return { written, stopped: "budget" };
      if (error instanceof ModelUnavailableError) return { written, stopped: "disabled" };
      // 这一篇失败就跳过，明天再试。
    }
  }
  return { written, stopped: null };
}

async function paperRows(words: Interests = NO_WORDS): Promise<HotRow[]> {
  const from = yearAgo(beijingDate(new Date()));
  const rows = await sql<{ id: string; title: string; abstract: string; journal: string; published: string; doi: string; citations: number; zh: PaperZh; figures: Figure[] | null }[]>`
    SELECT p.id, p.title, p.abstract, p.journal, p.published, p.doi, p.citations, p.zh, m.figures
    FROM hot_papers p LEFT JOIN hot_paper_media m ON m.id = p.id
    WHERE p.published >= ${from} AND (p.zh->>'relevant')::boolean`;
  const today = beijingDate(new Date());
  const graph = await citationGraph();
  const modelNames = new Map(modelList().map((model) => [model.id, model.name]));
  return rows.map((row): HotRow => {
    const used = (graph.models.get(row.id) ?? []).flatMap((id) => modelNames.get(id) ?? []);
    const citedBy = graph.citedBy.get(row.id)?.length ?? 0;
    const rate = monthlyCitations(row.citations, row.published, today);
    // 发表不到 90 天的还谈不上引用速度，先写发表了多久。
    const days = Math.round((Date.parse(today) - Date.parse(row.published)) / 86_400_000);
    const facts: HotFact[] = [days < FRESH_DAYS
      ? { label: "发表", value: days > 0 ? `${days} 天前` : "今天", note: row.citations ? `已被引用 ${row.citations.toLocaleString("zh-CN")} 次` : "还没有引用" }
      : { label: "被引用", value: `${row.citations.toLocaleString("zh-CN")} 次`, note: `每月约 ${rate.toFixed(1)} 次` }];
    if (row.zh.problem) facts.push({ label: "解决的问题", value: row.zh.problem, note: row.zh.problemNote });
    if (row.zh.evidence) facts.push({ label: "证据", value: row.zh.evidence, note: row.zh.evidenceNote });
    return {
      name: row.zh.title || row.title,
      href: `/hot/papers/${row.id}`,
      kicker: [row.journal, row.published.slice(0, 7)].filter(Boolean).join(" · "),
      facts,
      basis: [],
      ...scored([[100 * logScale(rate, 30), "每月被引用速度"]]),
      direction: paperField(`${row.title}\n${row.abstract}`),
      summary: plainZh(row.zh.result ?? "") || undefined,
      image: proxiedImage(row.figures?.[0]?.url, "reading") ?? undefined,
      mine: matchWords(words, [row.title, row.abstract, row.journal, row.zh.title, row.zh.problem, row.zh.result].join("\n")),
      date: row.published,
      related: [used.length ? `引用了榜上的模型：${used.slice(0, 4).join("、")}${used.length > 4 ? ` 等 ${used.length} 个` : ""}` : "", citedBy ? `榜上 ${citedBy} 篇论文引用了它` : ""].filter(Boolean).join("；") || undefined,
    };
  });
}

/** 新发表的分：几个新闻源提到（最多算 3 个）50 分，期刊 30 或 18 分，越新越多、最多 20 分。 */
export function freshScore(mentions: number, tier: number, published: string, today: string): { score: number; scoreNote: string; why: string } {
  const days = Math.max(0, Math.round((Date.parse(today) - Date.parse(published)) / 86_400_000));
  const parts: Array<[number, string]> = [
    [50 * Math.min(mentions, 3) / 3, "新闻源提到"],
    [tier === 1 ? 30 : 18, "期刊"],
    [20 * Math.max(0, 1 - days / FRESH_DAYS), "新近"],
  ];
  const why = [mentions ? `${mentions} 个新闻源提到` : "", tier === 1 ? "综合或医学顶刊" : "领域顶刊", days ? `${days} 天前发表` : "今天发表"].filter(Boolean).join(" · ");
  return { ...scored(parts), why };
}

/** DOI → 有几个新闻源提到它：正文或链接里写了这个 DOI，Nature 的文章链接也算。只看近 120 天收的新闻。 */
async function mentionsOf(dois: readonly string[]): Promise<Map<string, number>> {
  const wanted = [...new Set(dois.filter(Boolean).map((doi) => doi.toLowerCase()))];
  if (!wanted.length) return new Map();
  const rows = await sql<{ doi: string; n: number }[]>`
    WITH found AS (
      SELECT a.source_id, lower(rtrim(m[1], '.,;)')) AS doi
      FROM articles a, regexp_matches(coalesce(a.body_html, '') || ' ' || a.url, '(10\\.[0-9]{4,9}/[^\\s"<>&?#]+)', 'g') AS m
      WHERE a.created_at > now() - interval '120 days'
      UNION
      SELECT a.source_id, '10.1038/' || lower(substring(a.url from 'nature\\.com/articles/([A-Za-z0-9.-]+)'))
      FROM articles a WHERE a.url ~ 'nature\\.com/articles/' AND a.created_at > now() - interval '120 days'
    )
    SELECT doi, count(DISTINCT source_id)::int AS n FROM found WHERE doi = ANY(${wanted}) GROUP BY doi`;
  return new Map(rows.map((row) => [row.doi, row.n]));
}

/** 论文栏的「近 90 天新发表」：已经在前 30 的不重复列。 */
async function freshPapers(rows: readonly HotRow[]): Promise<Array<HotRow & { why: string }>> {
  const today = beijingDate(new Date());
  const papers = await sql<{ id: string; doi: string; tier: number; published: string }[]>`
    SELECT id, doi, tier, published FROM hot_papers
    WHERE tier IS NOT NULL AND published >= ${daysBefore(today, FRESH_DAYS)} AND (zh->>'relevant')::boolean`;
  const mentions = await mentionsOf(papers.map((paper) => paper.doi));
  const top = new Set(rows.slice(0, SHOW).map((row) => row.href));
  const byHref = new Map(rows.map((row) => [row.href, row]));
  return papers.flatMap((paper) => {
    const row = byHref.get(`/hot/papers/${paper.id}`);
    return row && !top.has(row.href) ? [{ ...row, ...freshScore(mentions.get(paper.doi.toLowerCase()) ?? 0, paper.tier, paper.published, today) }] : [];
  }).sort((a, b) => b.score - a.score || (b.date ?? "").localeCompare(a.date ?? ""));
}

/** 发表以来平均每月被引用几次；不满一个月按一个月算。新论文和老论文这样才比得了。 */
export function monthlyCitations(citations: number, published: string, today: string): number {
  const months = (Date.parse(today) - Date.parse(published)) / (30.44 * 86_400_000);
  return citations / Math.max(1, months);
}

const FIELDS: Array<[string, RegExp]> = [
  ["病理与医学影像", /patholog|histolog|whole-slide|radiolog|imaging|tomograph|\bCT\b|\bMRI\b|mammogra|ultrasound|segmentation|retina|fundus|x-ray/i],
  ["医学大模型与智能体", /language model|\bLLMs?\b|chatbot|\bagents?\b|\bGPT|clinician|physician|documentation|scribe/i],
  ["单细胞与组学", /single-cell|cell atlas|transcriptom|spatial|omics|cell embedding|cell type/i],
  ["基因组与调控", /genom|\bDNA\b|regulatory|promoter|enhancer|variant|gene expression/i],
  ["蛋白与分子设计", /protein|ligand|docking|molecul|lipid|antibod|peptide|enzyme|drug/i],
  ["神经科学", /\bbrain|neuro/i],
];

/** 先看题目，题目看不出再看摘要。 */
export function paperField(text: string): string {
  const [title = "", abstract = ""] = text.split("\n");
  return FIELDS.find(([, pattern]) => pattern.test(title))?.[0] ?? FIELDS.find(([, pattern]) => pattern.test(abstract))?.[0] ?? "其他";
}

// ---------- 汇总 ----------

/** 本机的关注词。一行一组，同一件事的几种说法用 / 隔开，标签用第一个；- 开头是排除词，出现了就不标；# 后是注释。 */
export interface Interests { groups: string[][]; exclude: string[] }
const NO_WORDS: Interests = { groups: [], exclude: [] };

export function interestWords(text: string): Interests {
  const out: Interests = { groups: [], exclude: [] };
  for (const raw of text.split("\n")) {
    const line = raw.replace(/#.*/, "").trim();
    const words = line.replace(/^-/, "").split(/[/／]/).map((word) => word.trim()).filter(Boolean);
    if (!words.length) continue;
    if (line.startsWith("-")) out.exclude.push(...words);
    else out.groups.push(words);
  }
  return out;
}

function interests(): Interests {
  try {
    return interestWords(readFileSync(path.join(REPO_ROOT, "interests.txt"), "utf8"));
  } catch {
    return NO_WORDS;
  }
}

/** 英文词按整词对（protein 不算 proteins 里的，scRNA 不算 scRNAs 以外的拼接），中文按出现就算；不分大小写。 */
function mentions(word: string, text: string): boolean {
  if (/[^\x00-\x7f]/.test(word)) return text.toLowerCase().includes(word.toLowerCase());
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![A-Za-z0-9])${escaped}(?![A-Za-z0-9])`, "i").test(text);
}

/** 对上了哪几组，每组报第一个词；出现排除词就一个都不报。 */
export function matchWords(words: Interests, text: string): string[] | undefined {
  if (words.exclude.some((word) => mentions(word, text))) return undefined;
  const hit = words.groups.filter((group) => group.some((word) => mentions(word, text))).map((group) => group[0]!);
  return hit.length ? hit : undefined;
}

interface RankRow { day: string; kind: string; key: string; rank: number; score: number; direction: string }

/** 和 7 天内最早存的那份比：名次 ↑↓，那天不在前 30 的算新上榜，那天在前 30 现在掉出去的单列；方向热度同样比那天。 */
export function compared(list: HotList, history: readonly RankRow[]): HotList {
  const since = history.map((row) => row.day).sort()[0];
  if (!since) return list;
  const then = history.filter((row) => row.day === since).sort((a, b) => b.score - a.score);
  const before = new Map(then.map((row) => [row.key, row.rank]));
  const oldScores = directionScores(then);
  return {
    rows: list.rows.map((row, index) => {
      const old = before.get(row.href);
      return { ...row, move: old === undefined || (old > SHOW && index < SHOW) ? "new" : old - (index + 1) };
    }),
    directions: list.directions.map((item) => ({ ...item, change: item.score - (oldScores.get(item.name)?.score ?? 0) })),
    since,
    dropped: list.rows.flatMap((row, index) => index >= SHOW && (before.get(row.href) ?? Infinity) <= SHOW ? [{ name: row.name, href: row.href, rank: index + 1 }] : []),
  };
}

/** 每个药只取它的下一个看点；该出没见到的和一年内要出的，按日子排，页面再分两栏。 */
export function calendarOf(rows: readonly HotRow[], today: string): NonNullable<HotList["upcoming"]> {
  const limit = `${Number(today.slice(0, 4)) + 1}${today.slice(4, 7)}`;
  return rows.flatMap((row) => row.next && (row.next.kind !== "upcoming" || row.next.date <= limit) ? [{ ...row.next, name: row.name, href: row.href }] : [])
    .sort((a, b) => a.date.localeCompare(b.date));
}

const firstSentence = (text: string) => /^[^。！？]*[。！？]?/.exec(text)?.[0] ?? text;

/**
 * 每张榜挑一件：
 * 药：日历里三个月内要出、或半年内该出没见到结果的，挑评分最高的药；
 * 模型：前 30 里被引用涨得最快的（两年都要有 100 次以上）；
 * 论文：近三个月发表的里评分最高的，没有就放宽到半年。
 */
export function todayPicks(board: Omit<HotBoard, "today">, today: string): TodayPick[] {
  const month = today.slice(0, 7);
  const shift = (months: number) => {
    const date = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + months, 1));
    return date.toISOString().slice(0, 7);
  };
  const picks: TodayPick[] = [];
  const scores = new Map(board.drugs.rows.map((row) => [row.href, row.score]));
  const drug = (board.drugs.upcoming ?? [])
    .filter((item) => item.kind === "upcoming" ? item.date <= shift(3) : item.date >= shift(-6))
    .sort((a, b) => (scores.get(b.href) ?? 0) - (scores.get(a.href) ?? 0) || a.date.localeCompare(b.date))[0];
  if (drug) {
    const text = {
      upcoming: `${drug.label} 预计 ${drug.date} 出主要结果。`,
      awaiting: `${drug.label} ${drug.date} 已经收完数据，登记里还没有结果。`,
      overdue: `${drug.label} 原定 ${drug.date} 出结果，登记还写着预计。`,
    }[drug.kind];
    picks.push({ kind: "drugs", name: drug.name, href: drug.href, why: drug.kind === "upcoming" ? "药物 · 最近要出结果" : "药物 · 该出结果了", text });
  }
  const rising = board.models.rows.slice(0, SHOW).flatMap((row) => {
    const [before, now] = (row.trend ?? []).slice(-2);
    if (!before || !now || before.count < 100) return [];
    const year = now.projected ?? now.count;
    return year < 100 ? [] : [{ row, now, year, growth: year / before.count - 1, before }];
  }).sort((a, b) => b.growth - a.growth)[0];
  if (rising && rising.growth > 0) {
    const yearText = rising.now.projected ? `今年按全年折算约被引用 ${rising.year.toLocaleString("zh-CN")} 次` : `${rising.now.year} 年被引用 ${rising.year.toLocaleString("zh-CN")} 次`;
    picks.push({
      kind: "models", name: rising.row.name, href: rising.row.href, why: "模型 · 涨得最快",
      text: `${yearText}，比 ${rising.before.year} 年多 ${Math.round(rising.growth * 100)}%，是前 ${SHOW} 个模型里涨得最快的。`,
    });
  }
  const recent = (months: number) => board.papers.rows.find((row) => row.date && row.date.slice(0, 7) >= shift(-months));
  const paper = recent(3) ?? recent(6);
  if (paper) picks.push({ kind: "papers", name: paper.name, href: paper.href, why: "论文 · 新发表里评分最高", text: [paper.kicker, firstSentence(paper.summary ?? "")].filter(Boolean).join("：") });
  return picks;
}

const daysBefore = (today: string, days: number) => new Date(Date.parse(today) - days * 86_400_000).toISOString().slice(0, 10);
const KINDS = ["drugs", "models", "papers"] as const;

let cache: { at: number; board: HotBoard } | null = null;
/** 名单改了，下一次打开就重算。 */
export const forgetBoard = () => { cache = null; };

/** 数据一天只变几次，算一次缓存一小时。 */
export async function hotBoard(): Promise<HotBoard> {
  if (cache && Date.now() - cache.at < 3_600_000) return cache.board;
  const words = interests();
  const today = beijingDate(new Date());
  const history = await sql<RankRow[]>`
    SELECT day::text AS day, kind, key, rank, score, direction FROM hot_ranks WHERE day >= ${daysBefore(today, 7)} AND day < ${today}`;
  const of = (kind: string, list: HotList) => compared(list, history.filter((row) => row.kind === kind));
  const drugs = listOf(await drugRows(words));
  const papers = listOf(await paperRows(words));
  const lists = {
    drugs: { ...of("drugs", drugs), upcoming: calendarOf(drugs.rows, today) },
    models: of("models", listOf(await modelRows(words))),
    papers: { ...of("papers", papers), fresh: await freshPapers(papers.rows) },
  };
  const board: HotBoard = { ...lists, today: todayPicks(lists, today) };
  cache = { at: Date.now(), board };
  return board;
}

/** 档案页右栏：这一条在榜上第几、分从哪来、同方向还有谁。 */
export interface Standing {
  board: (typeof KINDS)[number];
  /** 在总榜的名次；近 90 天新发表的论文看 fresh。 */
  rank: number | null;
  total: number;
  fresh?: { rank: number; total: number; why: string };
  move?: number | "new";
  since?: string;
  score: number;
  scoreNote: string;
  direction: string;
  trend?: YearCount[];
  peers: Array<{ name: string; href: string; kicker: string; score: number; rank: number }>;
}

export async function standingOf(board: Standing["board"], href: string): Promise<Standing | null> {
  const list = (await hotBoard())[board];
  const index = list.rows.findIndex((row) => row.href === href);
  const freshIndex = list.fresh?.findIndex((row) => row.href === href) ?? -1;
  const row = freshIndex >= 0 ? list.fresh![freshIndex]! : list.rows[index];
  if (!row) return null;
  return {
    board,
    rank: freshIndex >= 0 || index < 0 ? null : index + 1,
    total: list.rows.length,
    fresh: freshIndex >= 0 ? { rank: freshIndex + 1, total: list.fresh!.length, why: list.fresh![freshIndex]!.why } : undefined,
    move: freshIndex >= 0 ? undefined : row.move,
    since: list.since,
    score: row.score,
    scoreNote: row.scoreNote,
    direction: row.direction,
    trend: row.trend,
    peers: list.rows.flatMap((other, at) => other.direction === row.direction && other.href !== href ? [{ name: other.name, href: other.href, kicker: other.kicker, score: other.score, rank: at + 1 }] : []).slice(0, 5),
  };
}

/** 把今天的名次存下来，明天拿来比。一天存一份，同一天再存就覆盖。 */
export async function saveRanks(): Promise<number> {
  cache = null;
  const board = await hotBoard();
  const day = beijingDate(new Date());
  const rows = KINDS.flatMap((kind) => {
    const seen = new Set<string>();
    return board[kind].rows.flatMap((row, index) => {
      if (seen.has(row.href)) return [];
      seen.add(row.href);
      return [{ day, kind, key: row.href, rank: index + 1, score: row.score, direction: row.direction }];
    });
  });
  if (rows.length) {
    await sql`INSERT INTO hot_ranks ${sql(rows)}
      ON CONFLICT (day, kind, key) DO UPDATE SET rank = EXCLUDED.rank, score = EXCLUDED.score, direction = EXCLUDED.direction`;
  }
  return rows.length;
}

export async function refreshHot(): Promise<void> {
  await refreshPapers();
  await refreshModels();
  await writeVerdicts();
  await writePapers();
  await writeModels();
  await refreshPaperRefs();
  await saveRanks();
}

// ---------- 详情页 ----------

export interface ResearchLink { name: string; how: string; href: string | null }
export interface RelationNode extends ResearchLink { key: string; side: "up" | "self" | "down" }
/** from → to：from 在先，to 用到了它（建立在它上面，或参考文献里引用了它）。 */
export interface RelationEdge { from: string; to: string; kind: "builds" | "cites" }
/** more：每边超过 RELATION_SIDE 个、没画进图里的。 */
export interface Relations { nodes: RelationNode[]; edges: RelationEdge[]; more: ResearchLink[] }
type Uses = (href: string) => Array<{ href: string; kind: RelationEdge["kind"] }>;
export const RELATION_SIDE = 12;

/** 本条居中；它用到的在 up，用到它的在 down。两边条目之间互相用到的，也连上。 */
export function relationsOf(self: { name: string; href: string }, up: Array<[ResearchLink, RelationEdge["kind"]]>, down: Array<[ResearchLink, RelationEdge["kind"]]>, usesOf: Uses): Relations {
  const nodes: RelationNode[] = [{ name: self.name, how: "", href: self.href, key: self.href, side: "self" }];
  const edges: RelationEdge[] = [];
  const more: ResearchLink[] = [];
  const place = (link: ResearchLink, side: "up" | "down") => {
    const key = link.href ?? link.name;
    if (nodes.some((node) => node.key === key)) return key;
    if (nodes.filter((node) => node.side === side).length >= RELATION_SIDE) {
      if (!more.some((item) => (item.href ?? item.name) === key)) more.push(link);
      return null;
    }
    nodes.push({ ...link, key, side });
    return key;
  };
  for (const [link, kind] of up) { const key = place(link, "up"); if (key) edges.push({ from: key, to: self.href, kind }); }
  for (const [link, kind] of down) { const key = place(link, "down"); if (key) edges.push({ from: self.href, to: key, kind }); }
  const keys = new Set(nodes.map((node) => node.key));
  for (const node of nodes) {
    if (node.side === "self" || !node.href) continue;
    for (const use of usesOf(node.href)) if (keys.has(use.href) && use.href !== self.href) edges.push({ from: use.href, to: node.key, kind: use.kind });
  }
  const seen = new Set<string>();
  return { nodes, more, edges: edges.filter((edge) => edge.from !== edge.to && !seen.has(`${edge.from}>${edge.to}`) && !!seen.add(`${edge.from}>${edge.to}`)) };
}

/** 榜上条目用到了谁：模型看谱系，论文看参考文献。 */
function usesIn(graph: CitationGraph, models: ReadonlyMap<string, ModelEntry>): Uses {
  return (href) => {
    const [, kind, id = ""] = /^\/hot\/(models|papers)\/(.+)$/.exec(href) ?? [];
    if (kind === "models") return (models.get(id)?.buildsOn ?? []).flatMap((item) => item.id ? [{ href: `/hot/models/${item.id}`, kind: "builds" as const }] : []);
    if (kind === "papers") return [
      ...(graph.models.get(id) ?? []).map((model) => ({ href: `/hot/models/${model}`, kind: "cites" as const })),
      ...(graph.papers.get(id) ?? []).map((paper) => ({ href: `/hot/papers/${paper}`, kind: "cites" as const })),
    ];
    return [];
  };
}
export interface ResearchPage {
  kind: "model" | "paper";
  name: string;
  /** 论文的英文原题。 */
  original: string;
  kicker: string;
  intro: string | null;
  facts: HotFact[];
  standing: Standing | null;
  sections: Array<{ title: string; body: string }>;
  /** 模型谱系和参考文献连成的图。 */
  relations: Relations;
  figures: Array<{ src: string; caption: string }>;
  links: Array<{ href: string; label: string }>;
  trend?: YearCount[];
}

/** 图注：中文翻译在前，后面写明是原文第几张图、出自哪里。 */
function figureList(figures: readonly Figure[], zh: readonly string[] = []): ResearchPage["figures"] {
  return figures.flatMap((figure, index) => {
    const src = proxiedImage(figure.url, "reading");
    const label = /^graphical abstract$/i.test(figure.caption) ? "图形摘要" : /^(\S+\s*\d+[A-Za-z]?)/.exec(figure.caption)?.[1] ?? "";
    return src ? [{ src, caption: [zh[index], `原文 ${label}，${figure.source}`].filter(Boolean).join("。") }] : [];
  });
}

/** 免费模型爱把 DNA、RNA 硬译成全称，显示时换回来。 */
export const plainZh = (text: string) => text.replace(/脱氧核糖核酸/g, "DNA").replace(/核糖核酸/g, "RNA");

const sections = (pairs: Array<[string, string | undefined]>) => pairs.flatMap(([title, body]) => body?.trim() ? [{ title, body: plainZh(body.trim()) }] : []);

export async function modelPage(id: string): Promise<ResearchPage | null> {
  const list = modelList();
  const model = list.find((item) => item.id === id);
  if (!model) return null;
  const row = (await modelRows()).find((item) => item.href === `/hot/models/${id}`);
  if (!row) return null;
  const [detail] = await sql<ModelDetail[]>`SELECT * FROM hot_model_details WHERE id = ${id}`;
  const graph = await citationGraph();
  const paperNames = new Map(listOf(await paperRows()).rows.map((paper) => [paper.href, paper.name]));
  const citedBy = [...paperNames].flatMap(([href, name]): Array<[ResearchLink, "cites"]> => graph.citedBy.get(id)?.includes(href.slice("/hot/papers/".length)) ? [[{ name, how: "", href }, "cites"]] : []);
  const zh = detail?.zh;
  const known = new Map(list.map((item) => [item.id, item]));
  const up = model.buildsOn.flatMap((item): ResearchLink[] => {
    const other = item.id ? known.get(item.id) : undefined;
    const name = other?.name ?? item.name;
    return name ? [{ name, how: item.how, href: other ? `/hot/models/${other.id}` : null }] : [];
  });
  const down = list.flatMap((other) => other.buildsOn.filter((item) => item.id === id).map((item) => ({ name: other.name, how: item.how, href: `/hot/models/${other.id}` })));
  const links = [
    model.doi ? { href: `https://doi.org/${model.doi}`, label: `论文：${detail?.title || model.doi}${detail?.journal ? `（${detail.journal} ${detail.year ?? ""}）` : ""}` } : null,
    model.repo ? { href: `https://github.com/${model.repo}`, label: `代码：github.com/${model.repo}` } : null,
    ...model.sources.filter((url) => /^https?:/.test(url) && !url.includes(model.doi || "\u0000")).map((url) => ({ href: url, label: url })),
  ].filter((link): link is { href: string; label: string } => !!link);
  return {
    kind: "model",
    name: model.name,
    original: "",
    kicker: [model.org, model.field].filter(Boolean).join(" · "),
    intro: plainZh(zh?.intro || model.does) || null,
    facts: row.facts,
    standing: await standingOf("models", `/hot/models/${id}`),
    sections: sections([
      ["它是什么，怎么工作", zh?.what],
      ["新在哪", zh?.innovation],
      ["论文里的结果", zh?.result],
      ["能拿来做什么", zh?.uses],
      ["还做不到的", zh?.limits],
    ]),
    relations: relationsOf({ name: model.name, href: `/hot/models/${id}` }, up.map((link) => [link, "builds"]), [...down.map((link): [ResearchLink, "builds"] => [link, "builds"]), ...citedBy], usesIn(graph, known)),
    trend: row.trend,
    figures: detail?.figures.length ? figureList(detail.figures, zh?.figures) : detail?.image ? figureList([{ url: detail.image, caption: "", source: `github.com/${model.repo}` }]).map((figure) => ({ ...figure, caption: `出自代码仓库说明，github.com/${model.repo}` })) : [],
    // 同一个地址只留第一次出现的那条，「代码：」这样的说明不被来源清单盖掉。
    links: links.filter((link, index) => links.findIndex((other) => other.href.replace(/\/$/, "") === link.href.replace(/\/$/, "")) === index),
  };
}

export async function paperPage(id: string): Promise<ResearchPage | null> {
  const rows = listOf(await paperRows()).rows;
  const row = rows.find((item) => item.href === `/hot/papers/${id}`);
  if (!row) return null;
  const graph = await citationGraph();
  const models = new Map(modelList().map((model) => [model.id, model]));
  const paperNames = new Map(rows.map((paper) => [paper.href, paper.name]));
  const paperLink = (paperId: string): Array<[ResearchLink, "cites"]> => {
    const href = `/hot/papers/${paperId}`;
    const name = paperNames.get(href);
    return name ? [[{ name, how: "", href }, "cites"]] : [];
  };
  const cites = [
    ...(graph.models.get(id) ?? []).flatMap((modelId): Array<[ResearchLink, "cites"]> => {
      const model = models.get(modelId);
      return model ? [[{ name: model.name, how: model.does, href: `/hot/models/${model.id}` }, "cites"]] : [];
    }),
    ...(graph.papers.get(id) ?? []).flatMap(paperLink),
  ];
  // 引用它的论文按榜上名次排，画不下时留下最热的。
  const citedBy = rows.flatMap((paper) => graph.citedBy.get(id)?.includes(paper.href.slice("/hot/papers/".length)) ? paperLink(paper.href.slice("/hot/papers/".length)) : []);
  const [paper] = await sql<{ title: string; doi: string; zh: PaperZh; authors: string | null; pmcid: string | null; figures: Figure[] | null }[]>`
    SELECT p.title, p.doi, p.zh, m.authors, m.pmcid, m.figures FROM hot_papers p LEFT JOIN hot_paper_media m ON m.id = p.id WHERE p.id = ${id}`;
  if (!paper) return null;
  const zh = paper.zh;
  const authors = (paper.authors ?? "").split(", ").filter(Boolean);
  return {
    kind: "paper",
    name: row.name,
    original: paper.title,
    kicker: [row.kicker, authors.length ? `${authors.slice(0, 3).join("、")}${authors.length > 3 ? " 等" : ""}` : ""].filter(Boolean).join(" · "),
    intro: null,
    facts: row.facts,
    standing: await standingOf("papers", `/hot/papers/${id}`),
    // 要解决的问题和证据已经在上面的事实卡里，正文不再重复。
    sections: sections([
      ["怎么做的", zh.method],
      ["结果", zh.result],
      ["还不能全信的地方", zh.limits],
    ]),
    relations: relationsOf({ name: row.name, href: `/hot/papers/${id}` }, cites, citedBy, usesIn(graph, models)),
    figures: figureList(paper.figures ?? [], zh.figures),
    links: [
      paper.doi ? { href: `https://doi.org/${paper.doi}`, label: `原文：${paper.title}` } : null,
      { href: `https://pubmed.ncbi.nlm.nih.gov/${id}/`, label: `PubMed ${id}` },
      paper.pmcid ? { href: `https://pmc.ncbi.nlm.nih.gov/articles/${paper.pmcid}/`, label: `全文（${paper.pmcid}）` } : null,
    ].filter((link): link is { href: string; label: string } => !!link),
  };
}
