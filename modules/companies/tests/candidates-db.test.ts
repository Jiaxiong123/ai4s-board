// 要测试库：完整测试（npm test）里跑。
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { closeDb, sql } from "@aihot/backend/db";
import { decideCandidate } from "../candidates.ts";

after(() => closeDb());

test("库里已改成加入、名单文件写不进去：仍算加入成功，也不能再改第二次", async () => {
  const repo = `test-lab/sync-fails-${process.pid}`;
  await sql`INSERT INTO hot_model_candidates (repo, draft) VALUES (${repo}, ${sql.json({ name: "X", org: "", field: "结构预测", does: "", buildsOn: [] })})`;
  try {
    assert.equal(await decideCandidate(repo, "add", async () => { throw new Error("disk full"); }), true);
    const [row] = await sql<{ status: string }[]>`SELECT status FROM hot_model_candidates WHERE repo = ${repo}`;
    assert.equal(row?.status, "added");
    assert.equal(await decideCandidate(repo, "reject", async () => undefined), false);
  } finally {
    await sql`DELETE FROM hot_model_candidates WHERE repo = ${repo}`;
  }
});
