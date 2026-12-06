import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { TOPICS } from "@aihot/backend/publication/topics";
import { timeline } from "../server.ts";
import { layout, type Milestone } from "../layout.ts";

const item = (date: string, kind: string): Milestone => ({ date, kind, title: date, url: "https://example.org" });

test("the timeline runs in order, cards of one row never overlap, and each year is written once", () => {
  const items = [item("2014", "公司"), item("2023-06", "药物"), item("2023-07", "技术"), item("2023-08", "合作"), item("2024-01-05", "药物")];
  const { placed, years, width } = layout(items, 190);
  assert.deepEqual(years.map((y) => y.year), ["2014", "2023", "2024"]);
  for (const up of [true, false]) {
    const row = placed.filter((p) => p.up === up);
    for (let i = 1; i < row.length; i++) assert.ok(row[i]!.x - row[i - 1]!.x >= 190);
  }
  for (let i = 1; i < placed.length; i++) assert.ok(placed[i]!.x > placed[i - 1]!.x);
  assert.ok(width > placed.at(-1)!.x + 190);
});

test("later news joins the checked history, one item a day", () => {
  const past = [{ date: "2023", kind: "药物" as const, title: "旧", url: "https://example.org" }];
  const news = [{ id: "a", title: "重要", at: "2026-12-05T17:00:00Z" }, { id: "b", title: "转载", at: "2026-12-05T18:00:00Z" }, { id: "c", title: "前一天", at: "2026-12-05T01:00:00Z" }];
  assert.deepEqual(timeline(past, news).map((m) => [m.date, m.title]), [["2023", "旧"], ["2026-12-05", "前一天"], ["2026-12-06", "重要"]]);
});

test("every checked milestone has a company page, a valid date and kind, and a source", () => {
  const slugs = new Set(TOPICS.filter((t) => t.group === "company").map((t) => t.slug));
  const dir = new URL("../../../industry/milestones/", import.meta.url);
  for (const file of readdirSync(dir).filter((name) => name.endsWith(".json"))) {
    for (const [slug, items] of Object.entries(JSON.parse(readFileSync(new URL(file, dir), "utf8")) as Record<string, Milestone[]>)) {
      assert.ok(slugs.has(slug), `${file}: ${slug}`);
      for (const m of items) {
        assert.match(m.date, /^\d{4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?)?$/, `${slug} ${m.title}`);
        assert.ok(m.date <= "2026-12-31" && ["药物", "技术", "合作", "公司"].includes(m.kind) && m.title && /^https?:\/\//.test(m.url), `${slug} ${m.title}`);
      }
      assert.deepEqual(items.map((m) => m.date), items.map((m) => m.date).sort(), `${slug} is in order`);
    }
  }
});
