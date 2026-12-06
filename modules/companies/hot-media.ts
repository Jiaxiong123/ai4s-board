// 热点榜的配图和原文材料：论文原图从 PMC 开放获取归档取，没有就去出版社公开的图片服务器找图 1，模型再用 GitHub 说明文件里的第一张图。打不开的不绕。
import { guardedFetch } from "@aihot/backend/lib/http-fetch";
import type { PaperInfo } from "./facts.ts";
import { publisherFigures, readXml } from "./refresh.ts";

export type Figure = PaperInfo["figures"][number];

/** OpenAlex 的摘要是「词 → 位置」的倒排表，拼回原文。 */
export function abstractFromIndex(index: unknown): string {
  if (!index || typeof index !== "object") return "";
  const words: string[] = [];
  for (const [word, positions] of Object.entries(index as Record<string, unknown>)) {
    if (Array.isArray(positions)) for (const at of positions) if (typeof at === "number") words[at] = word;
  }
  return words.filter(Boolean).join(" ");
}

/** 「https://www.ncbi.nlm.nih.gov/pmc/articles/8371605」→「PMC8371605」。 */
export function pmcidOf(value: unknown): string | null {
  const digits = /(?:PMC)?(\d{5,})\/?$/i.exec(String(value ?? ""))?.[1];
  return digits ? `PMC${digits}` : null;
}

export { natureFigureUrl } from "./refresh.ts";

/** 论文正文里的原图，最多 4 张。PMC 里没有的，去出版社公开的图片服务器找图 1（见 publisherFigures）。 */
export async function paperFigures(pmcid: string | null, source: string, doi = ""): Promise<Figure[]> {
  const figures = pmcid ? (await readXml(pmcid, source, [], doi)).figures.slice(0, 4) : [];
  return figures.length ? figures : doi ? await publisherFigures(doi, source) : [];
}

const BADGE = /shields\.io|badge|travis|circleci|codecov|colab\.research|zenodo\.org\/badge|\.svg(?:\?|$)|logo|icon|banner_small/i;

/** 说明文件里第一张不是徽章的图，相对地址按仓库根目录补全。 */
export function readmeImage(markdown: string, repo: string): string | null {
  const base = `https://raw.githubusercontent.com/${repo}/HEAD/`;
  const candidates = [
    ...[...markdown.matchAll(/!\[[^\]]*\]\(\s*<?([^)\s>]+)>?/g)].map((match) => ({ at: match.index ?? 0, src: match[1]! })),
    ...[...markdown.matchAll(/<img\b[^>]*\bsrc=["']([^"']+)["']/gi)].map((match) => ({ at: match.index ?? 0, src: match[1]! })),
  ].sort((a, b) => a.at - b.at);
  for (const { src } of candidates) {
    if (BADGE.test(src) || !/\.(?:png|jpe?g|gif|webp)(?:\?|$)/i.test(src)) continue;
    try {
      const url = new URL(src.replace(/^\.\//, ""), base);
      // github.com/…/blob/… 是网页，换成原图地址。
      return url.host === "github.com" ? url.toString().replace("github.com", "raw.githubusercontent.com").replace("/blob/", "/") : url.toString();
    } catch { /* 下一张 */ }
  }
  return null;
}

/** 仓库说明文件原文。拿不到返回空字符串。 */
export async function readme(repo: string): Promise<string> {
  try {
    const res = await guardedFetch(`https://raw.githubusercontent.com/${repo}/HEAD/README.md`, { headers: { "user-agent": "ai4s-board/1.0" }, timeoutMs: 20_000, maxBytes: 1_000_000 });
    return res.status === 200 ? res.text() : "";
  } catch {
    return "";
  }
}

/** 给模型看的说明文件：去掉代码、图片、网址和标记，只留前 3000 字。 */
export function readmeText(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/[#*_>`|]/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim()
    .slice(0, 3000);
}
