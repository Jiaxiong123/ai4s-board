// 每个药一次调用，写完全部中文解读。材料没变不重写。排在新闻处理后面。
import { readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { COMPANIES } from "@aihot/industry/companies";
import { REPO_ROOT } from "@aihot/backend/config";
import { sql } from "@aihot/backend/db";
import { modelCallsEnabled } from "@aihot/backend/config";
import { sha256 } from "@aihot/backend/lib/ids";
import { chatJson, escapeControlCharsInStrings } from "@aihot/backend/providers/llm";
import { BudgetExceededError, ModelUnavailableError } from "@aihot/backend/providers/receipts";
import { beijingDate, beijingMidnight } from "@aihot/contracts/time";
import { BARE_CAPTION, chartOf, gateText, importance, registryText, type BriefInfo, type PaperInfo, type StudyRecord } from "./facts.ts";
import { LIST_LIMIT } from "./drugs.ts";
import { studyFromRow, type StudyRow } from "./page.ts";

/** 药物解读每天最多这么多次。免费模型每天的总上限（750 次）在 budgets 表里，不在这里改。 */
export const BRIEF_DAILY_CAP = 250;
const PROMPT_VERSION = "drug-brief-4";

const section = z.object({
  intro: z.string().catch(""),
  effect: z.string().catch(""),
  effectNote: z.string().catch(""),
  chart: z.string().catch(""),
  problem: z.string().catch(""),
  problemNote: z.string().catch(""),
  what: z.string().catch(""),
  design: z.array(z.string()).catch([]),
  innovation: z.string().catch(""),
  summary: z.string().catch(""),
  indications: z.array(z.object({ en: z.string().catch(""), zh: z.string().catch("") })).catch([]),
  inclusion: z.array(z.string()).catch([]),
  exclusion: z.array(z.string()).catch([]),
  primary: z.array(z.string()).catch([]),
  secondary: z.array(z.string()).catch([]),
  figures: z.array(z.string()).catch([]),
});

function tryParse(body: string): unknown | undefined {
  try {
    return JSON.parse(body);
  } catch {
    try {
      return JSON.parse(escapeControlCharsInStrings(body));
    } catch {
      return undefined;
    }
  }
}

/** 模型常把字段包成 {value, sources}，或写到试验清单时被截断。收成扁平字段；收不回来就交给校验变成空。 */
export function flattenBrief(text: string): unknown {
  let body = text.trim();
  const fence = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(body);
  if (fence) body = fence[1]!.trim();
  const start = body.indexOf("{");
  if (start === -1) return {};
  body = body.slice(start);
  return normalizeBrief(tryParse(body) ?? repairBrief(body) ?? {});
}

function repairBrief(body: string): unknown | undefined {
  let inString = false;
  let escaped = false;
  const stack: string[] = [];
  let cut = -1;
  let open: string[] = [];
  for (let i = 0; i < body.length; i++) {
    const ch = body[i]!;
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === "\"") inString = false;
      continue;
    }
    if (ch === "\"") inString = true;
    else if (ch === "{" || ch === "[") stack.push(ch);
    else if (ch === "}" || ch === "]") stack.pop();
    else if (ch === "," && stack.length) {
      cut = i;
      open = stack.slice();
    }
  }
  if (cut < 0) return undefined;
  const closers = open.reverse().map((ch) => ch === "{" ? "}" : "]").join("");
  return tryParse(body.slice(0, cut) + closers);
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function textOf(value: unknown): string {
  if (typeof value === "string") return value.trim();
  const item = record(value);
  if (!item) return "";
  for (const key of ["value", "text", "body", "zh", "description", "stage"]) {
    if (typeof item[key] === "string" && item[key].trim()) return item[key].trim();
  }
  return "";
}

function unwrapBrief(value: unknown): Record<string, unknown> {
  const item = record(value) ?? {};
  const keys = Object.keys(item);
  const inner = keys.length === 1 ? record(item[keys[0]!]) : null;
  if (inner && ("intro" in inner || "indications" in inner || "design" in inner || "what" in inner)) return inner;
  return item;
}

function stepsOf(value: unknown): string[] {
  const item = record(value);
  const list = Array.isArray(value) ? value : Array.isArray(item?.steps) ? item.steps : [value];
  return list.map(textOf).filter(Boolean);
}

function normalizeBrief(value: unknown): unknown {
  const obj = unwrapBrief(value);
  return {
    ...Object.fromEntries(["intro", "effect", "effectNote", "chart", "problem", "problemNote", "what", "innovation", "summary"].map((key) => [key, textOf(obj[key])])),
    ...Object.fromEntries(["design", "inclusion", "exclusion", "primary", "secondary"].map((key) => [key, stepsOf(obj[key])])),
    indications: (Array.isArray(obj.indications) ? obj.indications : []).map((item) => ({ en: textOf(record(item)?.en), zh: textOf(record(item)?.zh) })).filter((item) => item.en && item.zh),
    figures: stepsOf(obj.figures),
  };
}

/** 写稿规则只放在 skill 的蒸馏版里，提示词从这里读，避免两处各写一套。 */
export function writingRules(): string {
  return readFileSync(path.join(REPO_ROOT, ".grok/skills/ai4s-dossier/dist/write-lite.md"), "utf8").trim();
}

const SYSTEM = `${writingRules()}

只返回一个 JSON 对象，键和范文一样，不要包在别的键下面，不要加解释。`;

interface PaperBit { title: string; journal: string; abstract: string; pmid: string; doi: string; passages: string; figures: PaperInfo["figures"] }

function paperBlock(papers: readonly PaperBit[]): string {
  return [...papers].sort((a, b) => (a.pmid || a.doi).localeCompare(b.pmid || b.doi)).map((paper) => [
    paper.pmid ? `来源 PMID${paper.pmid}` : "",
    paper.doi ? `来源 ${paper.doi}` : "",
    [paper.title, paper.journal].join(" "),
    ...paper.figures.filter((figure) => !BARE_CAPTION.test(figure.caption)).map((figure) => `图 ${figure.caption}`),
    paper.abstract,
    paper.passages,
  ].filter(Boolean).join("\n")).filter(Boolean).join("\n\n");
}

/** 档案页展开的那一项试验。 */
function leadStudy(studies: readonly StudyRecord[]): StudyRecord {
  return [...studies].sort((a, b) => importance(b) - importance(a) || b.updated.localeCompare(a.updated))[0]!;
}

/** 材料按试验号、论文号排稳，避免同一批材料因行序变化被当成新材料重写。超长时先留最重要的试验和论文。 */
export function briefMaterial(studies: readonly StudyRecord[], papers: readonly PaperBit[]): string {
  const papersText = paperBlock(papers);
  const ordered = [...studies].sort((a, b) => a.nctId.localeCompare(b.nctId));
  const studyText = ordered.map(registryText).filter(Boolean).join("\n\n");
  const main = studies.length ? leadStudy(studies) : undefined;
  const chart = chartOf(main);
  const top = [main ? `重点试验 ${main.nctId}` : "", chart && !chart.fromLiters ? `结果图 ${chart.title}` : ""].filter(Boolean).join("\n");
  const naive = [top, studyText, papersText].filter(Boolean).join("\n\n");
  if (naive.length <= 24_000) return naive;
  const ranked = [...studies].sort((a, b) => importance(b) - importance(a) || a.nctId.localeCompare(b.nctId));
  const lead = ranked[0] ? registryText(ranked[0]) : "";
  const rest = ranked.slice(1).map(registryText).filter(Boolean).join("\n\n");
  return [top, lead, papersText, rest].filter(Boolean).join("\n\n").slice(0, 24_000);
}

export function briefMaterialHash(studies: readonly StudyRecord[], papers: readonly PaperBit[]): string {
  return sha256(`${PROMPT_VERSION}\n${briefMaterial(studies, papers)}`);
}

/** 图注按材料里的顺序对上；个数不对就全不要，免得张冠李戴。 */
export function checked(data: z.infer<typeof section>, material: string, leadId: string): BriefInfo {
  const clean = (text: string) => gateText(text, material);
  const captions = [...material.matchAll(/^图 (.+)$/gm)].map((match) => match[1]!);
  const items = (list: readonly string[]) => list.map(clean).map((item) => item.replace(/[。；]$/, "")).filter(Boolean);
  const trial = { nctId: leadId, inclusion: items(data.inclusion), exclusion: items(data.exclusion), primary: items(data.primary), secondary: items(data.secondary) };
  const { problem, problemNote } = { problem: clean(data.problem), problemNote: clean(data.problemNote) };
  const title = /^结果图 (.+)$/m.exec(material)?.[1] ?? "";
  const effect = clean(data.effect).replace(/。$/, "");
  return {
    intro: clean(data.intro),
    effect,
    effectNote: effect ? clean(data.effectNote).replace(/。$/, "") : "",
    chart: { en: title, zh: title ? clean(data.chart).replace(/。$/, "") : "" },
    problem,
    problemNote: problem ? problemNote : "",
    what: clean(data.what),
    design: data.design.map(clean).filter(Boolean),
    innovation: clean(data.innovation),
    summary: clean(data.summary),
    indications: data.indications.filter((item) => material.includes(item.en) && clean(item.zh)),
    trial,
    figures: captions.length === data.figures.length ? captions.flatMap((en, i) => { const zh = clean(data.figures[i]!); return zh ? [{ en, zh }] : []; }) : [],
  };
}

/** 旧解读的重写和补写，只用全模型每天额度的前这么多；剩下的留给新闻和第一次写的解读。 */
export const REWRITE_SHARE = 0.8;

/** 今天的解读调用次数，加上全模型当天已用次数。写进库的条数不算，空回答也占用次数。rewrite：这条已经写过，是重写。 */
export function briefsAllowed(callsToday: number, llmUsed: number, perDay: number | null, cap = BRIEF_DAILY_CAP, rewrite = false): boolean {
  if (callsToday >= cap) return false;
  if (rewrite && perDay != null && llmUsed >= perDay * REWRITE_SHARE) return false;
  // shortcut: 留出大约 30 次给新闻。解读有单独预算后再去掉这道线。
  return perDay == null || llmUsed < perDay - 30;
}

/** 这类调用今天还能不能再用一次免费模型。 */
export async function room(purpose = "drug_brief", cap = BRIEF_DAILY_CAP, rewrite = false): Promise<boolean> {
  const start = beijingMidnight(beijingDate(new Date()));
  const [calls] = await sql<{ n: number }[]>`
    SELECT count(*)::int AS n FROM receipt_attempts a
    JOIN receipts r ON r.id = a.receipt_id
    WHERE r.purpose = ${purpose} AND a.service = 'llm' AND a.origin = 'live' AND a.started_at >= ${start}`;
  const [used] = await sql<{ n: number }[]>`
    SELECT count(*)::int AS n FROM receipt_attempts WHERE service = 'llm' AND origin = 'live' AND started_at > now() - interval '1 day'`;
  const [budget] = await sql<{ per_day: number }[]>`SELECT per_day FROM budgets WHERE service = 'llm'`;
  return briefsAllowed(calls?.n ?? 0, used?.n ?? 0, budget?.per_day ?? null, cap, rewrite);
}

async function saveBrief(slug: string, key: string, materialHash: string, sections: BriefInfo) {
  await sql`INSERT INTO company_briefs (slug, drug_key, material_hash, sections, briefedat)
    VALUES (${slug}, ${key}, ${materialHash}, ${sql.json(sections as never)}, now())
    ON CONFLICT (slug, drug_key) DO UPDATE SET material_hash = EXCLUDED.material_hash, sections = EXCLUDED.sections, briefedat = now()`;
}

export async function writeBriefs(only?: readonly string[]): Promise<{ written: number; pending: number; stopped: string | null }> {
  if (!modelCallsEnabled()) return { written: 0, pending: 0, stopped: "disabled" };
  const allow = only ? new Set(only) : null;
  const pipes = await sql<{ slug: string; drugs: Array<{ key?: string; phase?: number; updated?: string }> }[]>`SELECT slug, drugs FROM company_pipeline`;
  const briefed = new Set((await sql<{ id: string }[]>`SELECT slug || ':' || drug_key AS id FROM company_briefs`).map((row) => row.id));
  const onBoard = new Set((await sql<{ key: string }[]>`
    SELECT key FROM hot_ranks WHERE kind = 'drugs' AND rank <= 30 AND day = (SELECT max(day) FROM hot_ranks WHERE kind = 'drugs')`).map((row) => row.key));
  // 没写过的先写；重写时榜上前 30 名先来，其余的用剩下的额度慢慢补。
  const jobs = pipes.filter((row) => !allow || allow.has(row.slug)).flatMap((row) => {
    const company = COMPANIES.find((item) => item.id === row.slug);
    return (row.drugs ?? []).slice(0, LIST_LIMIT).flatMap((drug) => drug.key ? [{
      slug: row.slug,
      key: drug.key,
      phase: drug.phase ?? 0,
      updated: drug.updated ?? "",
      star: company?.kind === "star",
    }] : []);
  }).map((job) => ({ ...job, rewrite: briefed.has(`${job.slug}:${job.key}`), top: onBoard.has(`/topics/${job.slug}/drugs/${encodeURIComponent(job.key)}`) }))
    .sort((a, b) => Number(a.rewrite) - Number(b.rewrite)
    || Number(b.top) - Number(a.top)
    || Number(b.star) - Number(a.star)
    || Number(b.phase >= 3) - Number(a.phase >= 3)
    || Number(b.slug === "insilico") - Number(a.slug === "insilico")
    || b.phase - a.phase
    || b.updated.localeCompare(a.updated));
  let written = 0;
  let pending = 0;
  for (const job of jobs) {
    const studies = (await sql<StudyRow[]>`
      SELECT nct_id, drug_key, title, status, phases, conditions, start_date, start_type, end_date, end_type,
        enrollment, allocation, model, masking, arms, inclusion, exclusion, primary_outcomes, secondary_outcomes,
        sites, officials, results, related, content_hash, updated
      FROM company_studies WHERE slug = ${job.slug} AND drug_key = ${job.key}`).map(studyFromRow);
    if (!studies.length) continue;
    const papers = await sql<PaperBit[]>`SELECT title, journal, abstract, pmid, doi, passages, figures FROM company_papers WHERE slug = ${job.slug} AND drug_key = ${job.key}`;
    const material = briefMaterial(studies, papers);
    const materialHash = briefMaterialHash(studies, papers);
    const [saved] = await sql<{ material_hash: string }[]>`SELECT material_hash FROM company_briefs WHERE slug = ${job.slug} AND drug_key = ${job.key}`;
    if (saved?.material_hash === materialHash) continue;
    pending++;
    if (!(await room("drug_brief", BRIEF_DAILY_CAP, job.rewrite))) return { written, pending, stopped: job.rewrite ? "share" : "cap" };
    try {
      const result = await chatJson({
        model: "default",
        purpose: "drug_brief",
        subject: `${job.slug}:${job.key}`,
        promptVersion: PROMPT_VERSION,
        system: SYSTEM,
        user: `药物键 ${job.key}\n\n${material}`,
        schema: section,
        parse: flattenBrief,
        temperature: 0,
        maxTokens: 12_000,
      });
      const brief = checked(result.data, material, leadStudy(studies).nctId);
      // 一句都没留下时不记哈希，否则材料没变就永远不会再写。
      if (!brief.intro && !brief.what && !brief.indications.length && !brief.trial?.primary.length) continue;
      await saveBrief(job.slug, job.key, materialHash, brief);
      written++;
    } catch (error) {
      if (error instanceof BudgetExceededError) return { written, pending, stopped: "budget" };
      if (error instanceof ModelUnavailableError) return { written, pending, stopped: "disabled" };
      // 这一条失败就先跳过，明天材料还在会再试。
    }
  }
  return { written, pending: 0, stopped: null };
}
