import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { REPO_ROOT, modelCallsEnabled } from "@aihot/backend/config";
import { sql } from "@aihot/backend/db";
import { chatJson } from "@aihot/backend/providers/llm";
import { BudgetExceededError, ModelUnavailableError } from "@aihot/backend/providers/receipts";
import { beijingDate } from "@aihot/contracts/time";
import { room } from "./brief.ts";
import { ADDED_MODELS_FILE, citationGraph, curatedModels, forgetBoard, modelList, yearAgo, type CandidateView } from "./hot.ts";
import { readme, readmeText } from "./hot-media.ts";
import { fetchJson } from "./refresh.ts";

/** 候选从哪来：榜上论文的摘要、近 120 天新闻的正文和链接里写到的 GitHub 仓库。
 * shortcut: 只认 GitHub 链接，新闻只写了模型名、没给链接的认不出来；要认名字时再加。 */
const REPO = /github\.com\/([A-Za-z0-9-]{1,39})\/([A-Za-z0-9._-]{1,100})/gi;
const NOT_OWNER = new Set(["orgs", "topics", "features", "sponsors", "about", "marketplace", "settings", "login", "apps", "collections"]);
export const CANDIDATE_SHOW = 5;
const CANDIDATE_CAP = 10;
const CANDIDATE_PROMPT = "model-candidate-1";
const STARS_PER_RUN = 15;
const FIELDS = ["结构预测", "蛋白设计", "基因组与变异", "单细胞", "小分子与药物", "病理与医学影像", "医学大模型"];

/** 文字里提到的仓库，统一成小写的「owner/name」。 */
export function reposIn(text: string): string[] {
  const out = new Set<string>();
  for (const [, owner = "", name = ""] of text.matchAll(REPO)) {
    const repo = name.replace(/\.git$/i, "").replace(/[.]+$/, "");
    if (repo && !NOT_OWNER.has(owner.toLowerCase())) out.add(`${owner}/${repo}`.toLowerCase());
  }
  return [...out];
}

export interface CandidateStats { stars: number | null; citedBy: number; news: number }
const logScale = (value: number, top: number) => Math.min(1, Math.log10(1 + Math.max(0, value)) / Math.log10(1 + top));

/** 够格才列：GitHub 收藏 ≥ 300，或榜上 ≥ 2 篇论文引用，或 ≥ 2 条新闻提到。不够格是 null。 */
export function candidateScore(stats: CandidateStats): number | null {
  if (!((stats.stars ?? 0) >= 300 || stats.citedBy >= 2 || stats.news >= 2)) return null;
  return Math.round(40 * logScale(stats.stars ?? 0, 5000) + 30 * Math.min(stats.citedBy, 5) / 5 + 30 * Math.min(stats.news, 3) / 3);
}

export function candidateWhy(stats: CandidateStats): string {
  return [
    stats.stars !== null ? `GitHub ${stats.stars.toLocaleString("zh-CN")} 收藏` : "",
    stats.citedBy ? `榜上 ${stats.citedBy} 篇论文引用` : "",
    stats.news ? `${stats.news} 条新闻提到` : "",
  ].filter(Boolean).join(" · ");
}

interface Row { repo: string; papers: string[]; news: number; cited_by: number; stars: number | null; draft: Draft | null; status: string }

/** 每天研究榜跑完后：找出新仓库，更新它们被提到、被引用的次数，取一部分的收藏数。 */
export async function findCandidates(): Promise<number> {
  const known = new Set(modelList().flatMap((model) => model.repo ? [model.repo.toLowerCase()] : []));
  const graph = await citationGraph();
  const found = new Map<string, { papers: string[]; news: number; citedBy: number }>();
  const entry = (repo: string) => {
    if (!found.has(repo)) found.set(repo, { papers: [], news: 0, citedBy: 0 });
    return found.get(repo)!;
  };
  const papers = await sql<{ id: string; abstract: string }[]>`
    SELECT id, abstract FROM hot_papers WHERE (zh->>'relevant')::boolean AND published >= ${yearAgo(beijingDate(new Date()))}`;
  for (const paper of papers) {
    for (const repo of reposIn(paper.abstract)) {
      if (known.has(repo)) continue;
      const item = entry(repo);
      item.papers.push(paper.id);
      item.citedBy = Math.max(item.citedBy, graph.citedBy.get(paper.id)?.length ?? 0);
    }
  }
  const news = await sql<{ repo: string; n: number }[]>`
    SELECT m[1] AS repo, count(DISTINCT a.id)::int AS n
    FROM articles a, regexp_matches(coalesce(a.body_html, '') || ' ' || a.url, 'github\\.com/([A-Za-z0-9-]+/[A-Za-z0-9._-]+)', 'g') AS m
    WHERE a.created_at > now() - interval '120 days' GROUP BY 1`;
  for (const row of news) {
    const [repo] = reposIn(`github.com/${row.repo}`);
    if (repo && !known.has(repo)) entry(repo).news += row.n;
  }
  const old = new Map((await sql<Row[]>`SELECT * FROM hot_model_candidates`).map((row) => [row.repo, row]));
  // 收藏数要问 GitHub，没登录每小时只有 60 次：只问被提到最多的几个。
  const ask = new Set([...found].filter(([repo]) => (old.get(repo)?.status ?? "open") === "open")
    .sort(([, a], [, b]) => (b.news + b.citedBy + b.papers.length) - (a.news + a.citedBy + a.papers.length))
    .slice(0, STARS_PER_RUN).map(([repo]) => repo));
  for (const [repo, item] of found) {
    let stars = old.get(repo)?.stars ?? null;
    if (ask.has(repo)) {
      const got = await fetchJson(`https://api.github.com/repos/${repo}`, 1_000_000);
      const count = got.ok ? (got.body as { stargazers_count?: unknown }).stargazers_count : undefined;
      if (typeof count === "number") stars = count;
    }
    await sql`INSERT INTO hot_model_candidates (repo, papers, news, cited_by, stars)
      VALUES (${repo}, ${sql.json(item.papers)}, ${item.news}, ${item.citedBy}, ${stars})
      ON CONFLICT (repo) DO UPDATE SET papers = EXCLUDED.papers, news = EXCLUDED.news, cited_by = EXCLUDED.cited_by, stars = EXCLUDED.stars`;
  }
  return found.size;
}

const draftForm = z.object({
  isModel: z.preprocess((value) => value === true || value === "true", z.boolean()),
  name: z.string().catch(""),
  org: z.string().catch(""),
  field: z.string().catch(""),
  does: z.string().catch(""),
  buildsOn: z.array(z.object({ id: z.string(), how: z.string().catch("") })).catch([]),
});
/** mention：提到这个仓库的那篇论文的 DOI，只当来源，不当模型自己的论文（那篇可能只是用了或比较了它）。 */
type Draft = { name: string; org: string; field: string; does: string; buildsOn: Array<{ id: string; how: string }>; mention?: string; doi?: string };

/** 免费模型写的草稿只留能核对的：方向必须是名单里有的，建在谁上面只能是名单里的模型。 */
export function checkedDraft(data: z.infer<typeof draftForm>, knownIds: ReadonlySet<string>, mention: string): Draft | null {
  if (!data.isModel || !data.name.trim()) return null;
  return {
    name: data.name.trim().slice(0, 60),
    org: data.org.trim().slice(0, 60),
    field: FIELDS.includes(data.field) ? data.field : "其他",
    does: data.does.trim().slice(0, 80),
    buildsOn: data.buildsOn.filter((item) => knownIds.has(item.id)).slice(0, 4),
    mention,
  };
}

const ranked = (rows: Row[]) => rows
  .flatMap((row) => {
    const score = candidateScore({ stars: row.stars, citedBy: row.cited_by, news: row.news });
    return row.status === "open" && score !== null ? [{ row, score }] : [];
  })
  .sort((a, b) => b.score - a.score);

/** 给排在前面、还没有草稿的候选写草稿；不是模型的（数据集、工具包）记成 skipped，不再列。 */
export async function draftCandidates(): Promise<{ written: number; stopped: string | null }> {
  if (!modelCallsEnabled()) return { written: 0, stopped: "disabled" };
  const rows = await sql<Row[]>`SELECT * FROM hot_model_candidates WHERE status = 'open'`;
  const todo = ranked(rows).filter(({ row }) => !row.draft).slice(0, CANDIDATE_SHOW);
  const models = modelList();
  const knownIds = new Set(models.map((model) => model.id));
  const system = readFileSync(path.join(REPO_ROOT, ".grok/skills/ai4s-dossier/dist/candidate-lite.md"), "utf8").trim();
  let written = 0;
  for (const { row } of todo) {
    const paper = row.papers.length
      ? (await sql<{ title: string; abstract: string; doi: string }[]>`SELECT title, abstract, doi FROM hot_papers WHERE id = ${row.papers[0]!}`)[0]
      : undefined;
    const text = readmeText(await readme(row.repo));
    if (!text && !paper) continue;
    if (!(await room("model_candidate", CANDIDATE_CAP))) return { written, stopped: "cap" };
    try {
      const result = await chatJson({
        model: "default",
        purpose: "model_candidate",
        subject: row.repo,
        promptVersion: CANDIDATE_PROMPT,
        system,
        user: [
          `仓库 github.com/${row.repo}`,
          text ? `说明文件\n${text}` : "",
          paper ? `提到它的论文\n${paper.title}\n${paper.abstract}` : "",
          `已有模型\n${models.map((model) => `${model.id}：${model.name}`).join("\n")}`,
        ].filter(Boolean).join("\n\n"),
        schema: draftForm,
        temperature: 0,
        maxTokens: 2_000,
      });
      const draft = checkedDraft(result.data, knownIds, paper?.doi ?? "");
      if (draft) await sql`UPDATE hot_model_candidates SET draft = ${sql.json(draft as never)} WHERE repo = ${row.repo}`;
      else await sql`UPDATE hot_model_candidates SET status = 'skipped', decided_at = now() WHERE repo = ${row.repo}`;
      written++;
    } catch (error) {
      if (error instanceof BudgetExceededError) return { written, stopped: "budget" };
      if (error instanceof ModelUnavailableError) return { written, stopped: "disabled" };
    }
  }
  return { written, stopped: null };
}

/** 模型栏最下面：够格、有草稿、还没决定的前 5 个。 */
export async function listCandidates(): Promise<CandidateView[]> {
  const rows = await sql<Row[]>`SELECT * FROM hot_model_candidates WHERE status = 'open' AND draft IS NOT NULL`;
  const names = new Map(modelList().map((model) => [model.id, model.name]));
  return ranked(rows).slice(0, CANDIDATE_SHOW).map(({ row }) => ({
    repo: row.repo,
    name: row.draft!.name,
    org: row.draft!.org,
    field: row.draft!.field,
    does: row.draft!.does,
    buildsOn: row.draft!.buildsOn.flatMap((item) => names.get(item.id) ?? []),
    why: candidateWhy({ stars: row.stars, citedBy: row.cited_by, news: row.news }),
    href: `https://github.com/${row.repo}`,
  }));
}

/** 名单里的 id：名字转小写、只留字母数字和连字符；重了就在后面加数字。 */
export function modelId(name: string, taken: ReadonlySet<string>): string {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "model";
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  return id;
}

const LOOPBACK = /^(?:127\.\d{1,3}\.\d{1,3}\.\d{1,3}|::1|::ffff:127\.\d{1,3}\.\d{1,3}\.\d{1,3})$/;

/** 本机访客：连进接口的是本机（网页代理或本机命令），网页代理转来的访客地址也是本机。 */
export function localVisitor(socket: string | undefined, realIp: string | string[] | undefined): boolean {
  const visitor = Array.isArray(realIp) ? realIp[0] : realIp;
  return !!socket && LOOPBACK.test(socket) && (visitor === undefined || LOOPBACK.test(visitor.trim()));
}

/** 加入的模型以库里 status = 'added' 的候选为准，数据目录的名单文件按它整份重写：
 * 中途崩溃、文件坏了或被删了，下次重写就恢复，不会把候选卡住，也不会丢。先写临时文件再换名。 */
export function addedEntries(rows: ReadonlyArray<Pick<Row, "repo" | "draft">>, curated: ReadonlyArray<{ id: string; repo?: string | null }>): unknown[] {
  const taken = new Set(curated.map((model) => model.id));
  const known = new Set(curated.flatMap((model) => model.repo ? [model.repo.toLowerCase()] : []));
  return rows.flatMap((row) => {
    const draft = row.draft;
    if (!draft || known.has(row.repo)) return [];
    known.add(row.repo);
    const id = modelId(draft.name, taken);
    taken.add(id);
    // 早先的草稿把提及的论文存在 doi 里，一样只当来源。
    const mention = draft.mention ?? draft.doi ?? "";
    return [{
      id, name: draft.name, org: draft.org, field: draft.field, does: draft.does, problem: "", doi: "", repo: row.repo, buildsOn: draft.buildsOn,
      sources: [`https://github.com/${row.repo}`, mention ? `https://doi.org/${mention}` : ""].filter(Boolean),
    }];
  });
}

/** 从读库到换名整段拿着同一把数据库锁：接口和 worker 两个进程（Docker 下两个容器）一次只有一个在写，
 * 不会有拿旧数据的把新名单盖掉。临时文件名每次不同，两个容器的进程号一样也撞不上。 */
export async function syncAddedModels(): Promise<void> {
  await sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(hashtext('ai4s:added-models'))`;
    const rows = await tx<Row[]>`SELECT * FROM hot_model_candidates WHERE status = 'added' ORDER BY decided_at, repo`;
    mkdirSync(path.dirname(ADDED_MODELS_FILE), { recursive: true });
    const temp = `${ADDED_MODELS_FILE}.${randomUUID()}.tmp`;
    try {
      writeFileSync(temp, `${JSON.stringify(addedEntries(rows, curatedModels()), null, 2)}\n`);
      renameSync(temp, ADDED_MODELS_FILE);
    } finally {
      rmSync(temp, { force: true });
    }
  });
}

/** 看板主人点了「加入」或「不要」。加入的模型下次更新时取引用数、写中文解读。 */
export async function decideCandidate(repo: string, action: "add" | "reject", sync: () => Promise<void> = syncAddedModels): Promise<boolean> {
  // 在库里抢占这一条：两个标签页同时点，只有一个能改成功，另一个返回 false。
  const [row] = await sql<Row[]>`UPDATE hot_model_candidates SET status = ${action === "add" ? "added" : "rejected"}, decided_at = now()
    WHERE repo = ${repo} AND status = 'open' AND (${action} = 'reject' OR draft IS NOT NULL) RETURNING *`;
  if (!row) return false;
  // 库里改成功就算数。名单文件这次没写成也不报失败（再点会是 404）：接口启动、每天更新时会再同步。
  if (action === "add") await sync().catch((error: unknown) => console.error("ai4s: added models not written yet", error));
  forgetBoard();
  return true;
}
