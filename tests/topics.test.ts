// Topic pages: which articles a topic takes, and their counts.
// Written before the code, from the ways it can go wrong:
// - a company topic takes an article about another company that only mentions it (several subjects,
//   its name nowhere in the title), or drops one about it whose title names it in English, in another
//   case, next to Chinese text, or only by a product (it is the article's only subject);
// - a Latin name matches inside another word ("Metadata" is not Meta); a headline naming a company
//   that is not a subject of the article gets in;
// - a technical-direction topic stops taking its tags;
// - withdrawn or not yet released articles appear in a list or a count;
// - an article or story page names a topic its reports do not belong to;
// - an article page cannot tell which of its tags are a topic's own, so they link to filtered lists;
// - a topic without content has no page, or an unknown slug or a page past the end has one.
import { fact, mediaSource as MEDIA, officialSource as OFFICIAL, report, story, topicTag as T } from "./topic-fixtures.ts";
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { closeDb, sql } from "@aihot/backend/db";
import { stopBoss } from "@aihot/backend/jobs/queue";
import { TOPICS, loadTopicPage, listTopicSummaries, topicsOfStory } from "@aihot/backend/publication/topics";
import { buildApp } from "../apps/api/src/app.ts";

const app = await buildApp();

before(async () => {
  await sql`INSERT INTO sources (id, name, kind, tier, participation_mode, next_fetch_at) VALUES
    (${OFFICIAL}, 'Official', 'rss', 'T1', 'editorial', '2100-01-01'),
    (${MEDIA}, 'Media', 'rss', 'T2', 'editorial', '2100-01-01')`;
});
after(async () => {
  await app.close();
  await stopBoss();
  await closeDb();
});

const hoursAgo = (h: number) => new Date(Date.now() - h * 3600_000);
const ids = (items: Array<{ id: string }>) => items.map((i) => i.id);
const page = async (slug: string, p = 1) => {
  const data = await loadTopicPage(slug, p, new Date());
  assert.ok(data, `${slug} page ${p}`);
  return data;
};
/** Every article of a topic, over all its pages. */
async function members(slug: string): Promise<string[]> {
  const first = await page(slug);
  const out = ids(first.items);
  for (let p = 2; p <= first.pageCount; p++) out.push(...ids((await page(slug, p)).items));
  return out;
}

test("a company topic takes the articles about it, not the ones that only mention it", async () => {
  const about = await report({ at: hoursAgo(30), title: `AlphaFold 推出新版本 ${T}`, subjects: ["google"] });
  const product = await report({ at: hoursAgo(31), title: `AlphaFold 3 上线 ${T}`, subjects: ["google"] });
  const english = await report({ at: hoursAgo(32), title: `新方法公开 ${T}`, originalTitle: `Google DeepMind launches a method ${T}`, subjects: ["google", "openai"] });
  const subpoena = await report({ at: hoursAgo(33), title: `某期刊向 OpenAI 发出更正 ${T}`, subjects: ["openai", "google", "hugging-face"] });
  const lowerCase = await report({ at: hoursAgo(34), title: `openai 公布蛋白模型 ${T}`, subjects: ["openai", "google"] });
  const pact = await report({ at: hoursAgo(35), title: `二十余家实验室签署数据协议 ${T}`, subjects: ["openai", "google", "nvidia"] });
  const archive = await report({ at: hoursAgo(36), title: `Archive 标准发布，OpenAI 参与 ${T}`, subjects: ["arc", "openai"] });
  const adjacent = await report({ at: hoursAgo(37), title: `发布Arc的新方法 ${T}`, subjects: ["arc", "openai"] });
  const headline = await report({ at: hoursAgo(38), title: `Google 被一篇盘点提到 ${T}`, subjects: ["nvidia"] });
  const agent = await report({ at: hoursAgo(39), title: `科研智能体框架发布 ${T}`, tags: ["科研智能体"] });

  const google = await members("google");
  for (const id of [about, product, english]) assert.ok(google.includes(id), "about Google");
  for (const id of [subpoena, lowerCase, pact, headline]) assert.ok(!google.includes(id), "only mentions Google");
  const openai = await members("openai");
  for (const id of [subpoena, lowerCase, archive]) assert.ok(openai.includes(id), "about OpenAI");
  for (const id of [english, pact]) assert.ok(!openai.includes(id), "only mentions OpenAI");
  const arc = await members("arc");
  assert.ok(arc.includes(adjacent), "Arc next to Chinese text");
  assert.ok(!arc.includes(archive), "Archive is not Arc");
  assert.ok((await members("lab-agents")).includes(agent), "a technical direction takes its tag");

  // The article page names the topics it belongs to.
  const topicsOf = async (id: string) => {
    const res = await app.inject({ method: "GET", url: `/api/site/items/${id}` });
    return (JSON.parse(res.body) as { topics: Array<{ slug: string }> }).topics.map((t) => t.slug);
  };
  assert.deepEqual(await topicsOf(about), ["google", "new-methods"]);
  assert.deepEqual(await topicsOf(subpoena), ["openai", "new-methods"]);
  assert.deepEqual(await topicsOf(pact), ["new-methods"]);
  assert.deepEqual(await topicsOf(agent), ["lab-agents", "new-methods"]);
});

test("an article page says which of its tags are a topic's own", async () => {
  // A direction's or a form's tags, and the tag cards show for a company (its subject tag is never shown).
  const id = await report({ at: hoursAgo(3), title: `Google 公开科研智能体 ${T}`, subjects: ["google", "openai"], tags: ["科研智能体", "开源/仓库", "Google", "OpenAI", "框架"] });
  const res = await app.inject({ method: "GET", url: `/api/site/items/${id}` });
  const body = JSON.parse(res.body) as { tags: string[]; tagTopics: Record<string, string>; topics: Array<{ slug: string }> };
  assert.deepEqual(body.tags, ["新方法", "科研智能体", "开源/仓库", "Google", "OpenAI", "框架"]);
  assert.deepEqual(body.tagTopics, { "新方法": "new-methods", "科研智能体": "lab-agents", "开源/仓库": "open-resources", Google: "google", OpenAI: "openai" });
  // The company its title does not name is a topic of the tag, not of the article.
  assert.deepEqual(body.topics.map((t) => t.slug), ["google", "lab-agents", "new-methods", "open-resources"]);
});

test("renaming a company topic keeps its old full name usable for search", async () => {
  const id = await report({at: hoursAgo(2), title: `DeepMind 公开蛋白模型 ${T}`, subjects: ['google'], selected: false});
  for (const query of ['Google DeepMind', 'DeepMind']) {
    const res = await app.inject({method: 'GET', url: `/api/site/pool?q=${encodeURIComponent(query)}`});
    assert.equal(res.statusCode, 200);
    assert.ok(ids(JSON.parse(res.body).items).includes(id), 'full company names must still find subject-tagged reports');
  }
});

test("a story page names the topics of its reports", async () => {
  const launch = await story(`科研智能体框架 V2 发布 ${T}`);
  await report({ source: OFFICIAL, at: hoursAgo(26), title: `科研智能体框架 V2 发布 ${T}`, tags: ["科研智能体"], fact: await fact(launch.id, "发布 V2") });
  assert.deepEqual(await topicsOfStory(launch.id), [{ slug: "lab-agents", name: "科研智能体与自动化实验室" }, { slug: "new-methods", name: "新方法" }]);
});

test("withdrawn articles stay out of lists and counts", async () => {
  const kept = await report({ at: hoursAgo(5), title: `Isomorphic 公开药物模型 ${T}`, subjects: ["isomorphic"] });
  const withdrawn = await report({ at: hoursAgo(4), title: `Isomorphic 撤回的消息 ${T}`, subjects: ["isomorphic"] });
  await sql`UPDATE publications SET visibility = 'withdrawn' WHERE article_id = ${withdrawn}`;

  const data = await page("isomorphic");
  assert.deepEqual(ids(data.items), [kept]);
  assert.equal(data.topic.total, 1);
  const summary = (await listTopicSummaries()).topics.find((t) => t.slug === "isomorphic")!;
  assert.equal(summary.latest?.title, `Isomorphic 公开药物模型 ${T}`, "the index shows the newest public article");
});

test("every topic has a page; unknown topics and pages past the end have none", async () => {
  const empty = await page("materials");
  assert.equal(empty.topic.indexable, false, "a topic without content is not indexed");
  assert.deepEqual(empty.items, []);
  assert.equal(await loadTopicPage("not-a-topic", 1, new Date()), null);
  assert.equal(await loadTopicPage("materials", 2, new Date()), null);
  const index = await app.inject({ method: "GET", url: "/api/site/topics" });
  const body = JSON.parse(index.body) as { groups: Array<{ key: string }>; topics: Array<{ slug: string }> };
  assert.deepEqual(body.groups.map((g) => g.key), ["company", "field", "genre"]);
  assert.deepEqual(body.topics.map((t) => t.slug).sort(), TOPICS.map((t) => t.slug).sort(), "the index lists every topic");
});
