import assert from "node:assert/strict";
import test from "node:test";
import { boardRank, capBySource, diversifyBySource, rankBoard } from "@aihot/backend/events/board-rank";

test("a fresh single-source paper outranks a stale multi-source one, and extra sources help without beating a much higher score", () => {
  const freshOne = boardRank({ score: 90, ageHours: 2, sources: 1 });
  const staleMany = boardRank({ score: 70, ageHours: 40, sources: 4 });
  assert.ok(freshOne > staleMany, "freshness and score beat a stale cluster");
  assert.ok(boardRank({ score: 80, ageHours: 2, sources: 3 }) > boardRank({ score: 80, ageHours: 2, sources: 1 }));
  assert.ok(boardRank({ score: 95, ageHours: 2, sources: 1 }) > boardRank({ score: 60, ageHours: 2, sources: 5 }));
  assert.equal(boardRank({ score: 0, ageHours: 0, sources: 3 }), 0);
  assert.deepEqual(
    rankBoard([
      { id: "zero", score: 0, ageHours: 1, sources: 4 },
      { id: "one", score: 88, ageHours: 1, sources: 1 },
      { id: "old", score: 88, ageHours: 100, sources: 3 },
    ]).map((row) => row.id),
    ["one", "old"],
  );
});

test("今日重点 keeps one item per source, and papers hide the fourth from the same source", () => {
  const items = [
    { id: 1, source: "a" },
    { id: 2, source: "a" },
    { id: 3, source: "b" },
    { id: 4, source: "a" },
    { id: 5, source: "a" },
  ];
  assert.deepEqual(diversifyBySource(items, (item) => item.source, 3).map((item) => item.id), [1, 3]);
  const capped = capBySource(items, (item) => item.source, 3);
  assert.deepEqual(capped.shown.map((item) => item.id), [1, 2, 3, 4]);
  assert.deepEqual(capped.hidden.map((item) => item.id), [5]);
});
