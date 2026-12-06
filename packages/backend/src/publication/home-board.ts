// 首页三个区块：和热点榜同一套评分、新鲜度、来源数排序。读者打开页面时只读库。
import type { BoardCard, HomeBoard } from "@aihot/contracts/site";
import { COMPANIES } from "@aihot/industry/companies";
import { collectImageUrls } from "../content/presentation.ts";
import { sql } from "../db.ts";
import { capBySource, diversifyBySource, rankBoard } from "../events/board-rank.ts";
import { proxiedImage } from "../media/imgproxy.ts";
import { publicSourceName } from "./rules.ts";
import { browsedCondition, selectedCondition } from "./scope.ts";

const WINDOW_MS = 7 * 24 * 3600_000;
const PAPER_VISIBLE = 12;
const COMPANY_VISIBLE = 6;
const COMPANY_NAME = new Map(COMPANIES.map((company) => [`entity:${company.id}`, company.name]));

interface Row {
  id: string;
  title: string;
  summary: string | null;
  score: number;
  category: string | null;
  at: Date;
  source_id: string;
  source_name: string;
  tags: string[];
}

function card(row: Row, now: Date): BoardCard & { ageHours: number; sources: number } {
  return {
    id: row.id,
    title: row.title,
    summary: row.summary,
    source: publicSourceName(row.source_name),
    sourceId: row.source_id,
    score: Number(row.score),
    at: row.at.toISOString(),
    category: row.category,
    company: row.tags.map((tag) => COMPANY_NAME.get(tag)).find(Boolean) ?? null,
    cover: null,
    ageHours: Math.max(0, (now.getTime() - row.at.getTime()) / 3_600_000),
    sources: 1,
  };
}

/** 原文自己的图：分享图，没有就用正文第一张。 */
async function covers(ids: string[]): Promise<Map<string, string>> {
  const rows = await sql<{ id: string; cover: { url?: string } | null; media: never; body_html: string | null }[]>`
    SELECT id, cover, media, body_html FROM articles WHERE id = ANY(${ids}::text[])`;
  return new Map(rows.flatMap((row) => {
    const src = proxiedImage(collectImageUrls({ cover: row.cover, media: row.media, html: row.body_html }).find((url) => url.startsWith("http")), "image-1200");
    return src ? [[row.id, src] as const] : [];
  }));
}

export async function loadHomeBoard(now = new Date()): Promise<HomeBoard> {
  const from = new Date(now.getTime() - WINDOW_MS);
  const rows = await sql<Row[]>`
    SELECT p.article_id AS id, p.title, p.summary, p.score, p.category,
           coalesce(p.published_at, p.timeline_at) AS at,
           s.id AS source_id, s.name AS source_name, p.tags
    FROM publications p
    JOIN sources s ON s.id = p.source_id
    WHERE (${selectedCondition(now)} OR (p.category = 'company-news' AND ${browsedCondition(now)})) AND p.score > 0
      AND coalesce(p.published_at, p.timeline_at) > ${from}
      AND coalesce(p.published_at, p.timeline_at) <= ${now}
    ORDER BY p.score DESC, p.article_id DESC
    LIMIT 400`;
  const ranked = rankBoard(rows.map((row) => card(row, now)));
  // 企业新闻的评分按科研价值打，普遍偏低，所以单独成栏，不和论文比分数；每家公司只留一条。
  const companies = diversifyBySource(ranked.filter((item) => item.category === "company-news"), (item) => item.company ?? item.id, COMPANY_VISIBLE);
  const science = ranked.filter((item) => item.category !== "company-news");
  // 重点从排在最前的 8 个来源里挑，有原文配图的优先。
  const candidates = diversifyBySource(science, (item) => item.sourceId, 8);
  const images = await covers(candidates.map((item) => item.id));
  for (const item of candidates) item.cover = images.get(item.id) ?? null;
  const highlights = [...candidates].sort((a, b) => Number(!!b.cover) - Number(!!a.cover)).slice(0, 3);
  const used = new Set(highlights.map((item) => item.id));
  const papers = science.filter((item) => !used.has(item.id));
  const capped = capBySource(papers, (item) => item.sourceId, 3);
  const strip = (item: (typeof ranked)[number]): BoardCard => ({
    id: item.id, title: item.title, summary: item.summary, source: item.source, sourceId: item.sourceId,
    score: item.score, at: item.at, category: item.category, company: item.company, cover: item.cover,
  });
  return {
    highlights: highlights.map(strip),
    companies: companies.map(strip),
    papers: capped.shown.slice(0, PAPER_VISIBLE).map(strip),
    papersMore: [...capped.shown.slice(PAPER_VISIBLE), ...capped.hidden].map(strip),
  };
}
