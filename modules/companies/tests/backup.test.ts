import assert from "node:assert/strict";
import test from "node:test";
import { oldBackups } from "../backup.ts";

test("本机备份留最新 7 份，别的文件不碰", () => {
  const days = Array.from({ length: 9 }, (_, i) => `ai4s-2026-12-0${i + 1}.dump`);
  assert.deepEqual(oldBackups([...days, "notes.txt", "news-db-202612010410.dump"]), ["ai4s-2026-12-02.dump", "ai4s-2026-12-01.dump"]);
  assert.deepEqual(oldBackups(days.slice(0, 3)), []);
});
