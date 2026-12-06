// 药物来历只从 industry/drug-origins 读。没有记录的药不显示这一节。
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { REPO_ROOT } from "@aihot/backend/config";
import { drugKey } from "./drugs.ts";
import type { OriginInfo } from "./facts.ts";

let loaded: { stamp: string; data: Record<string, Record<string, OriginInfo>> } | null = null;

/** 一次热点榜要查几百个药；文件没改就用上次读的，改了（修改时间或文件名变了）才重读。 */
function origins(): Record<string, Record<string, OriginInfo>> {
  const dir = path.join(REPO_ROOT, "industry/drug-origins");
  const out: Record<string, Record<string, OriginInfo>> = {};
  let files: string[] = [];
  let stamp = "";
  try {
    files = readdirSync(dir).filter((file) => file.endsWith(".json")).sort();
    stamp = files.map((file) => `${file}:${statSync(path.join(dir, file)).mtimeMs}`).join("|");
  } catch {
    // 文件正好在改名或删除，这一下读不到修改时间：先用上次读到的。
    return loaded?.data ?? out;
  }
  if (loaded?.stamp === stamp) return loaded.data;
  for (const file of files) {
    try {
      Object.assign(out, JSON.parse(readFileSync(path.join(dir, file), "utf8")) as Record<string, Record<string, OriginInfo>>);
    } catch (error) {
      // 正在写的文件可能只有一半，别让一家公司拖垮所有页面。
      console.error(`drug-origins/${file}`, error instanceof Error ? error.message : error);
    }
  }
  loaded = { stamp, data: out };
  return out;
}

export function originOf(slug: string, key: string): OriginInfo | null {
  const rows = origins()[slug];
  if (!rows) return null;
  if (rows[key]) return rows[key]!;
  for (const row of Object.values(rows)) {
    if ([row.name, ...(row.aliases ?? [])].some((name) => name && drugKey(name) === key)) return row;
  }
  return null;
}
