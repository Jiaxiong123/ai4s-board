import assert from "node:assert/strict";
import { test } from "node:test";
import { changesOf, parseWatch, snapOf } from "../app/features/hot/watch-state.ts";

const row = (href: string, score: number, extra = {}) => ({ name: href, href, kicker: "", facts: [], basis: [], score, scoreNote: "", direction: "", ...extra });
const list = (...rows: ReturnType<typeof row>[]) => ({ rows, directions: [] });

test("关注的条目和现在比：名次、评分、看点、引用关系变了才算；不在候选里返回 null", () => {
  const before = snapOf(row("/a", 80), 2, "drugs");
  const same = { drugs: list(row("/b", 90), row("/a", 80)), models: list(), papers: list() };
  assert.deepEqual(changesOf(before, same), []);
  const moved = { drugs: list(row("/a", 85, { next: { date: "2027-06", kind: "upcoming", phase: 3, label: "3 期", note: "预计出主要结果", nctId: "N" } })), models: list(), papers: list() };
  assert.deepEqual(changesOf(before, moved)!.map((change) => change.kind), ["rank", "score", "next"]);
  assert.deepEqual(changesOf(before, moved)![0], { kind: "rank", from: 2, to: 1 });
  assert.equal(changesOf(before, { drugs: list(row("/b", 90)), models: list(), papers: list() }), null);
});

test("下榜后点过「都看过了」不再提醒；回到榜上提一次，看过后再下榜照常提醒；真空榜也算下榜", () => {
  const before = snapOf(row("/a", 80), 2, "drugs");
  assert.equal(changesOf(before, { drugs: list(), models: list(), papers: list() }), null);
  const seen = { ...before, gone: true };
  assert.deepEqual(changesOf(seen, { drugs: list(row("/b", 90)), models: list(), papers: list() }), []);
  assert.deepEqual(changesOf(seen, { drugs: list(row("/b", 90), row("/a", 80)), models: list(), papers: list() }), [{ kind: "back" }]);
  const again = snapOf(row("/a", 80), 2, "drugs");
  assert.equal(changesOf(again, { drugs: list(row("/b", 90)), models: list(), papers: list() }), null);
  assert.equal(parseWatch([{ ...seen }])[0]!.gone, true);
});

test("浏览器里存的关注：坏数据和站外地址都丢掉", () => {
  assert.deepEqual(parseWatch("x"), []);
  const kept = parseWatch([
    { href: "/hot/models/a", name: "A", tab: "models", rank: 3, score: 70, next: "", related: "" },
    { href: "//evil.example", name: "B", tab: "models" },
    { href: "javascript:alert(1)", name: "C", tab: "models" },
    { href: "/x", name: "D", tab: "other" },
  ]);
  assert.deepEqual(kept.map((item) => item.name), ["A"]);
});
