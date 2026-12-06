// 本机数据库备份：每天导一份到 .data/backups（仓库所在的外接盘，和数据库不在同一块盘），留最近 7 份。
// 引擎自带的备份要传到云存储，这里只在本机，不往外送数据。
import { execFile } from "node:child_process";
import { mkdir, readdir, rename, rm } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { config } from "@aihot/backend/config";
import { beijingDate } from "@aihot/contracts/time";

const run = promisify(execFile);
const KEEP = 7;

/** 按文件名里的日期排，最新的留 keep 份，其余返回去删。 */
export function oldBackups(files: readonly string[], keep = KEEP): string[] {
  return files.filter((file) => /^ai4s-\d{4}-\d{2}-\d{2}\.dump$/.test(file)).sort().reverse().slice(keep);
}

export async function backupLocally(now = new Date()): Promise<string> {
  const dir = path.join(config.dataDir, "backups");
  await mkdir(dir, { recursive: true });
  const file = path.join(dir, `ai4s-${beijingDate(now)}.dump`);
  // 密码走环境变量，不出现在进程列表和报错里。
  const url = new URL(config.databaseUrl);
  const env = { ...process.env, ...(url.password ? { PGPASSWORD: decodeURIComponent(url.password) } : {}) };
  url.password = "";
  // 先写临时文件，能列出目录才换成正式文件名：同一天重跑失败时，早上那份好的备份不会被截断。
  const temp = `${file}.${process.pid}.tmp`;
  try {
    await run("pg_dump", ["--format=custom", "--compress=6", "--no-owner", "--file", temp, url.href], { env, maxBuffer: 16 * 1024 * 1024 });
    await run("pg_restore", ["--list", temp], { maxBuffer: 64 * 1024 * 1024 });
    await rename(temp, file);
  } finally {
    await rm(temp, { force: true });
  }
  for (const old of oldBackups(await readdir(dir))) await rm(path.join(dir, old), { force: true });
  return file;
}
