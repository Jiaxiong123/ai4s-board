// 企业页：每天从 ClinicalTrials.gov 拉牵头试验，图标来自公司官网，大事记只从现在起的已收录动态积累。
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { REPO_ROOT } from "@aihot/backend/config";
import { COMPANIES } from "@aihot/industry/companies";
import { sql } from "@aihot/backend/db";
import { beijingDate } from "@aihot/contracts/time";
import { guardedFetch } from "@aihot/backend/lib/http-fetch";
import { defineServerModule, type TopicPageAsk } from "@aihot/backend/modules";
import { topicMembership } from "@aihot/backend/publication/topics";
import { browsedCondition } from "@aihot/backend/publication/scope";
import { writeBriefs } from "./brief.ts";
import { conditionZh, otherSpellings, proseZh } from "./facts.ts";
import { originOf } from "./origins.ts";
import { loadDossier } from "./page.ts";
import { refreshPipelines } from "./refresh.ts";
import { hotBoard, modelPage, paperPage, refreshHot, standingOf } from "./hot.ts";
import { backupLocally } from "./backup.ts";
import { findDossiers } from "./find.ts";
import { drugNeighbors } from "./peers.ts";
import { sessionPrincipal } from "@aihot/backend/admin/auth";
import { decideCandidate, draftCandidates, findCandidates, listCandidates, localVisitor, syncAddedModels } from "./candidates.ts";

const SITES: Record<string, string> = {
  hengrui: "https://www.hengrui.com/",
  beigene: "https://www.beigene.com/",
  innovent: "https://www.innoventbio.com/",
  cspc: "https://www.e-cspc.com/",
  "sino-biopharm": "https://www.sinobiopharm.com/",
  hansoh: "https://www.hspharm.com/",
  "fosun-pharma": "https://www.fosunpharma.com/",
  junshi: "https://www.junshipharma.com/",
  akeso: "https://www.akesobio.com/",
  "wuxi-apptec": "https://www.wuxiapptec.com/",
  insilico: "https://insilico.com/",
  xtalpi: "https://www.xtalpi.com/",
  lilly: "https://www.lilly.com/",
  "novo-nordisk": "https://www.novonordisk.com/",
  pfizer: "https://www.pfizer.com/",
  merck: "https://www.merck.com/",
  jnj: "https://www.jnj.com/",
  roche: "https://www.roche.com/",
  novartis: "https://www.novartis.com/",
  astrazeneca: "https://www.astrazeneca.com/",
  sanofi: "https://www.sanofi.com/",
  gsk: "https://www.gsk.com/",
  bms: "https://www.bms.com/",
  abbvie: "https://www.abbvie.com/",
  amgen: "https://www.amgen.com/",
  bayer: "https://www.bayer.com/",
  takeda: "https://www.takeda.com/",
  isomorphic: "https://www.isomorphiclabs.com/",
  recursion: "https://www.recursion.com/",
  schrodinger: "https://www.schrodinger.com/",
  absci: "https://www.absci.com/",
  insitro: "https://www.insitro.com/",
};

export interface Milestone { date: string; kind: "药物" | "技术" | "合作" | "公司" | "动态"; title: string; url: string }

/** 逐条查证过的历史（industry/milestones/*.json），按公司 id 归拢。 */
function history(): Record<string, Milestone[]> {
  const dir = path.join(REPO_ROOT, "industry/milestones");
  return Object.assign({}, ...readdirSync(dir).filter((file) => file.endsWith(".json")).map((file) => JSON.parse(readFileSync(path.join(dir, file), "utf8"))));
}
const HISTORY = history();

/** 历史接上后来收录的动态；同一家公司一天只留评分最高的一条（rows 已按评分排好）。 */
export function timeline(past: readonly Milestone[], news: readonly { id: string; title: string; at: string }[]): Milestone[] {
  const days = new Map<string, Milestone>();
  for (const item of news) {
    const date = beijingDate(item.at);
    if (!days.has(date)) days.set(date, { date, kind: "动态", title: item.title, url: `/items/${item.id}` });
  }
  return [...past, ...days.values()].sort((a, b) => a.date.localeCompare(b.date));
}

const ICON_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif", "image/x-icon", "image/vnd.microsoft.icon"]);

function iconHref(html: string, base: string): string {
  for (const tag of html.match(/<link\b[^>]*>/gi) ?? []) {
    if (!/\brel=["'][^"']*icon/i.test(tag)) continue;
    const href = /href=["']([^"']+)["']/i.exec(tag)?.[1];
    if (!href || href.startsWith("data:")) continue;
    try { return new URL(href, base).toString(); } catch { /* keep looking */ }
  }
  return new URL("/favicon.ico", base).toString();
}

function imageType(body: Buffer, header: string): string | null {
  const type = header.split(";")[0]?.trim().toLowerCase() ?? "";
  if (type.startsWith("text/") || type.includes("svg")) return null;
  if (body.subarray(0, 64).toString("utf8").trimStart().startsWith("<")) return null;
  if (ICON_TYPES.has(type)) return type === "image/vnd.microsoft.icon" ? "image/x-icon" : type;
  if (body.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (body[0] === 0xff && body[1] === 0xd8) return "image/jpeg";
  if (body.subarray(0, 4).toString() === "GIF8") return "image/gif";
  if (body[0] === 0 && body[1] === 0 && body[2] === 1 && body[3] === 0) return "image/x-icon";
  return null;
}

async function refreshIcon(slug: string, home: string) {
  try {
    const page = await guardedFetch(home, { headers: { "user-agent": "ai4s-board/1.0", accept: "text/html" }, timeoutMs: 15_000, maxBytes: 700_000 });
    if (page.status !== 200) return;
    const icon = await guardedFetch(iconHref(page.text(), page.url), { headers: { "user-agent": "ai4s-board/1.0", accept: "image/*" }, timeoutMs: 15_000, maxBytes: 200_000 });
    if (icon.status !== 200) return;
    const type = imageType(icon.body, icon.headers.get("content-type") ?? "");
    if (!type || icon.body.length < 32) return;
    await sql`INSERT INTO company_icons (slug, body, content_type, fetched_at)
      VALUES (${slug}, ${icon.body}, ${type}, now())
      ON CONFLICT (slug) DO UPDATE SET body = EXCLUDED.body, content_type = EXCLUDED.content_type, fetched_at = now()`;
  } catch {
    // 拿不到图标就继续用首字。
  }
}

async function refreshMilestones(now: Date) {
  await sql`INSERT INTO company_epoch (id, started_at) SELECT 1, ${now} WHERE NOT EXISTS (SELECT 1 FROM company_epoch WHERE id = 1)`;
  const [epoch] = await sql<{ started_at: Date }[]>`SELECT started_at FROM company_epoch WHERE id = 1`;
  if (!epoch) return;
  const ids = COMPANIES.map((company) => company.id);
  await sql`INSERT INTO company_milestones (article_id, slug, title, at)
    SELECT DISTINCT ON (p.article_id) p.article_id, membership.slug, p.title, p.timeline_at
    FROM publications p
    CROSS JOIN LATERAL unnest(${topicMembership()}) AS membership(slug)
    WHERE ${browsedCondition(now)} AND p.category = 'company-news' AND p.timeline_at >= ${epoch.started_at}
      AND membership.slug = ANY(${ids}::text[])
    ORDER BY p.article_id, membership.slug
    ON CONFLICT (article_id) DO UPDATE SET slug = EXCLUDED.slug, title = EXCLUDED.title, at = EXCLUDED.at`;
  await sql`DELETE FROM company_milestones AS m WHERE NOT EXISTS (
    SELECT 1 FROM publications p WHERE p.article_id = m.article_id AND p.visibility = 'public' AND p.category = 'company-news')`;
}

export async function refreshCompanies(ids?: readonly string[]) {
  const now = new Date();
  const list = ids?.length ? COMPANIES.filter((company) => ids.includes(company.id)) : COMPANIES;
  await refreshPipelines(list);
  if (ids?.length) return;
  await refreshMilestones(now);
  const icons = await sql<{ slug: string; fetched_at: Date }[]>`SELECT slug, fetched_at FROM company_icons`;
  const fresh = new Map(icons.map((row) => [row.slug, row.fetched_at.getTime()]));
  const week = 7 * 24 * 3600_000;
  for (const [slug, home] of Object.entries(SITES)) {
    const at = fresh.get(slug);
    if (at && now.getTime() - at < week) continue;
    await refreshIcon(slug, home);
  }
}

interface StoredDrug {
  name: string;
  key?: string;
  aliases?: string[];
  phase: number;
  conditions: string[];
  nctId: string;
  updated?: string;
  status?: string;
  enrollment?: number | null;
  phases?: Array<{ phase: number; when: string; filled: boolean }>;
}
interface IndexBlob {
  pipelines: Record<string, { drugs: StoredDrug[]; trialCount: number; note: string | null; fetchedAt: string }>;
  intros: Record<string, { intro: string; zh: string[] }>;
  milestones: Array<{ id: string; slug: string; title: string; at: string }>;
}

function pipelineOf(ask: TopicPageAsk): IndexBlob {
  const index = ask.index as IndexBlob | null;
  return index?.pipelines ? index : { pipelines: {}, intros: {}, milestones: [] };
}

function drugView(slug: string, drug: StoredDrug, brief: IndexBlob["intros"][string] | undefined) {
  if (!drug.key) return { ...drug, aliases: drug.aliases ?? [], intro: null, href: drug.nctId ? `https://clinicaltrials.gov/study/${drug.nctId}` : "" };
  const origin = originOf(slug, drug.key);
  const name = origin?.name || drug.name;
  const aliases = otherSpellings(name, [...(drug.aliases ?? []), ...(origin?.aliases ?? []), drug.name]);
  const known = [...new Set((drug.conditions ?? []).map((item) => conditionZh(item)).filter(Boolean))];
  const conditions = known.length ? known : brief?.zh ?? [];
  const line = proseZh(origin?.brief?.intro ?? brief?.intro ?? "");
  return { ...drug, name, aliases, conditions, intro: line || null, href: `/topics/${slug}/drugs/${encodeURIComponent(drug.key)}` };
}

export default defineServerModule({
  name: "companies",
  schedules: [
    { name: "companies.refresh", cron: "10 5 * * *", missed: "once", run: refreshCompanies },
    { name: "companies.briefs", cron: "40 6,13,20 * * *", missed: "once", run: () => writeBriefs() },
    { name: "companies.hot", cron: "20 8 * * *", missed: "once", run: async () => {
      // 名单文件写不进去只记一笔，药物、模型、论文三张榜照常更新。
      await syncAddedModels().catch((error: unknown) => console.error("ai4s: added models not written", error));
      await refreshHot();
      await findCandidates();
      await draftCandidates();
    } },
    { name: "board.backup", cron: "30 4 * * *", missed: "once", run: () => backupLocally() },
  ],
  http(app) {
    // 接口启动时按库里的候选状态重写一次加入的名单，上次写到一半退出的也补上。
    void syncAddedModels().catch(() => undefined);
    app.get("/api/ai4s-hot", async (_req, reply) => {
      const board = await hotBoard();
      // 候选不进一小时的缓存：点了「加入」「不要」，刷新就看得到。
      return reply.header("cache-control", "no-store").send({ ...board, models: { ...board.models, candidates: await listCandidates() } });
    });
    app.post("/api/ai4s-hot/candidates", async (req, reply) => {
      // 只认本站页面发来的 JSON：别的网页偷偷提交的表单带不上这两样。
      if (req.headers["sec-fetch-site"] !== "same-origin" || !String(req.headers["content-type"] ?? "").startsWith("application/json")) return reply.code(403).send();
      // 谁能改：在本机打开看板的人（网页代理从本机连进来，访客也是本机），或已登录管理后台的人。
      // 部署到别的机器（比如 Docker 对外开端口）时，只有管理员能点。
      if (!localVisitor(req.socket.remoteAddress, req.headers["x-real-ip"]) && !(await sessionPrincipal(req.headers.cookie))) return reply.code(403).send();
      const { repo, action } = (req.body ?? {}) as { repo?: unknown; action?: unknown };
      if (typeof repo !== "string" || !/^[a-z0-9-]{1,39}\/[a-z0-9._-]{1,100}$/.test(repo) || (action !== "add" && action !== "reject")) return reply.code(400).send();
      return (await decideCandidate(repo, action)) ? reply.send({ ok: true }) : reply.code(404).send();
    });
    app.get("/api/ai4s-hot/search", async (req, reply) => {
      const q = String((req.query as { q?: unknown }).q ?? "").trim().slice(0, 100);
      return reply.header("cache-control", "public, max-age=60").send(q ? await findDossiers(q) : []);
    });
    app.get("/api/ai4s-hot/:kind/:id", async (req, reply) => {
      const { kind, id } = req.params as { kind: string; id: string };
      const page = kind === "models" && /^[a-z0-9-]+$/.test(id) ? await modelPage(id) : kind === "papers" && /^\d+$/.test(id) ? await paperPage(id) : null;
      if (!page) return reply.code(404).send();
      return reply.header("cache-control", "public, max-age=300").send(page);
    });
    app.get("/api/companies/:slug/drugs/:drug", async (req, reply) => {
      const { slug, drug } = req.params as { slug: string; drug: string };
      const key = decodeURIComponent(drug);
      if (!/^[a-z0-9-]+$/.test(slug) || !/^[a-z0-9\u4e00-\u9fff]+$/.test(key)) return reply.code(404).send();
      const dossier = await loadDossier(slug, key);
      if (!dossier) return reply.code(404).send();
      // 不在热点榜上的药没有名次；榜算不出来也照常给档案。
      const standing = await standingOf("drugs", dossier.path).catch(() => null);
      const neighbors = await drugNeighbors(slug, key).catch(() => null);
      return reply.header("cache-control", "public, max-age=60").send({ ...dossier, standing, neighbors });
    });
    app.get("/api/company-icons/:slug", async (req, reply) => {
      const slug = (req.params as { slug: string }).slug;
      if (!/^[a-z0-9-]+$/.test(slug)) return reply.code(404).send();
      const [row] = await sql<{ body: Buffer; content_type: string }[]>`SELECT body, content_type FROM company_icons WHERE slug = ${slug}`;
      if (!row) return reply.code(404).send();
      return reply.header("cache-control", "public, max-age=86400").type(row.content_type).send(row.body);
    });
  },
  topics: {
    marks: async () => {
      const rows = await sql<{ slug: string }[]>`SELECT slug FROM company_icons`;
      const out: Record<string, { src: string; monogram: string; raster: boolean }> = {};
      for (const row of rows) {
        const company = COMPANIES.find((item) => item.id === row.slug);
        const letter = (company?.displayTag ?? row.slug).replace(/[^\p{L}\p{N}]/gu, "").slice(0, 1).toUpperCase() || "?";
        out[row.slug] = { src: `/api/company-icons/${row.slug}`, monogram: letter, raster: true };
      }
      return out;
    },
    page: {
      index: async () => {
        const pipelines = await sql<{ slug: string; drugs: StoredDrug[]; trial_count: number; note: string | null; fetched_at: Date }[]>`
          SELECT slug, drugs, trial_count, note, fetched_at FROM company_pipeline`;
        const intros = await sql<{ slug: string; drug_key: string; sections: { intro?: string; indications?: Array<{ zh: string }> } }[]>`
          SELECT slug, drug_key, sections FROM company_briefs`;
        const milestones = await sql<{ article_id: string; slug: string; title: string; at: Date }[]>`
          SELECT m.article_id, m.slug, m.title, m.at FROM company_milestones m JOIN publications p ON p.article_id = m.article_id
          ORDER BY p.score DESC NULLS LAST, m.at`;
        const blob: IndexBlob = {
          pipelines: Object.fromEntries(pipelines.map((row) => [row.slug, {
            drugs: row.drugs, trialCount: row.trial_count, note: row.note, fetchedAt: row.fetched_at.toISOString(),
          }])),
          intros: Object.fromEntries(intros.map((row) => [`${row.slug}:${row.drug_key}`, { intro: row.sections.intro ?? "", zh: (row.sections.indications ?? []).map((item) => item.zh).slice(0, 3) }])),
          milestones: milestones.map((row) => ({ id: row.article_id, slug: row.slug, title: row.title, at: row.at.toISOString() })),
        };
        return blob;
      },
      read(ask) {
        if (ask.topic.group !== "company" || ask.page !== 1) return null;
        const blob = pipelineOf(ask);
        const milestones = blob.milestones.filter((item) => item.slug === ask.topic.slug);
        return {
          recheck: milestones.map((item) => item.id),
          part(current) {
            const pipe = blob.pipelines[ask.topic.slug];
            return {
              drugs: (pipe?.drugs ?? []).map((drug) => drugView(ask.topic.slug, drug, blob.intros[`${ask.topic.slug}:${drug.key}`])),
              trialCount: pipe?.trialCount ?? 0,
              note: pipe?.note ?? null,
              fetchedAt: pipe?.fetchedAt ?? null,
              milestones: timeline(HISTORY[ask.topic.slug] ?? [], milestones.filter((item) => current.has(item.id))),
            };
          },
        };
      },
    },
  },
});
