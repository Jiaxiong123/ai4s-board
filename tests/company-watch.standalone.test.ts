// 公司分组写在 industry/companies.ts。主题页、机构名录和两份提示词必须用同一份名单。
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { COMPANIES } from "@aihot/industry/companies";
import { CATEGORIES, ENTITIES } from "@aihot/industry/taxonomy";

const pack = JSON.parse(readFileSync(new URL("../industry/topics.json", import.meta.url), "utf8")) as {
  topics: Array<{ slug: string; group: string; entityId?: string; tags?: string[] }>;
};
const prefilter = readFileSync(new URL("../industry/prompts/prefilter.md", import.meta.url), "utf8");
const score = readFileSync(new URL("../industry/prompts/selection-score.md", import.meta.url), "utf8");

test("the company list is the only source of China and overseas groups", () => {
  assert.equal(CATEGORIES.find((c) => c.key === "company-news")?.label, "企业动态");
  const bySlug = new Map(pack.topics.map((t) => [t.slug, t]));
  const tags = (region: "cn" | "overseas") => COMPANIES.filter((c) => c.region === region).map((c) => `entity:${c.id}`);
  assert.deepEqual(bySlug.get("china-companies")?.tags, tags("cn"));
  assert.deepEqual(bySlug.get("overseas-companies")?.tags, tags("overseas"));
  assert.equal(bySlug.get("china-companies")?.entityId, undefined);
  assert.equal(bySlug.get("overseas-companies")?.entityId, undefined);
  const overlap = tags("cn").filter((t) => tags("overseas").includes(t));
  assert.deepEqual(overlap, []);
  for (const company of COMPANIES) {
    assert.equal(ENTITIES[company.id]?.name, company.name, company.id);
    assert.equal(bySlug.get(company.id)?.entityId, company.id, company.id);
    assert.ok(prefilter.includes(company.name), company.name);
    assert.ok(score.includes(company.name), company.name);
  }
  assert.match(prefilter, /临床试验获批/);
  assert.match(score, /不要套用这一条/);
  const companies = pack.topics.filter((t) => t.group === "company");
  assert.equal(companies[0]?.slug, "china-companies");
  assert.equal(companies[1]?.slug, "overseas-companies");
  assert.equal(bySlug.get("isomorphic")?.slug, "isomorphic");
  assert.ok(bySlug.get("google"));
  const shown = COMPANIES.map((c) => c.displayTag);
  assert.equal(new Set(shown).size, shown.length, "卡片上的短名不能重复");
});
