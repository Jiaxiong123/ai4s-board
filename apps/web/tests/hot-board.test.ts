// 热点榜的研究栏：服务端直接把分栏、方向筛选、看点日历渲染出来；研究榜出错时「动态」照常打开。
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { FIXTURE_AT as at, fakeApi, startWebServer, type WebServer } from "./web-server.ts";

const drug = (name: string, direction: string, score: number) => ({
  name, href: `/topics/x/drugs/${name.toLowerCase()}`, kicker: `某公司 · ${direction}`, facts: [{ label: "疗效", value: "下降 20%", note: "" }],
  basis: [], score, scoreNote: `好于对照 40 + 被引用 ${score - 40}`, direction,
  next: { date: "2027-03", kind: "upcoming", phase: 3, label: "3 期 ALPHA", note: "预计出主要结果", nctId: "NCT1" },
});
const drugs = [drug("Alphamab", "肿瘤", 90), drug("Betaglutide", "代谢与肥胖", 80), drug("Gammacept", "肿瘤", 70)];
let boardFails = false;
let searchFails = false;
const paper = { name: "新模型读病理切片", href: "/hot/papers/1", kicker: "Nature · 2026-11", facts: [], basis: [], score: 70, scoreNote: "新闻源提到 33 + 期刊 30 + 新近 7", direction: "病理与医学影像", why: "2 个新闻源提到 · 综合或医学顶刊 · 30 天前发表" };
const candidate = { repo: "lab/demofold", name: "DemoFold", org: "某实验室", field: "结构预测", does: "输入蛋白序列，预测三维结构", buildsOn: ["ESM-2"], why: "GitHub 1,200 收藏", href: "https://github.com/lab/demofold" };

const api = fakeApi((url, res) => {
  if (url.pathname === "/api/site/hot") return { computedAt: at, windowHours: 48, entries: [] };
  if (url.pathname === "/api/ai4s-hot") {
    if (boardFails) { res.statusCode = 500; return { code: "error" }; }
    const empty = { rows: [], directions: [] };
    return {
      drugs: {
        rows: drugs,
        directions: [{ name: "肿瘤", score: 160, count: 2 }, { name: "代谢与肥胖", score: 80, count: 1 }],
        upcoming: [{ ...drugs[0]!.next, name: "Alphamab", href: drugs[0]!.href }],
      },
      models: { ...empty, rows: [{ ...paper, href: "/hot/models/esm2", name: "ESM-2" }], candidates: [candidate] }, papers: { ...empty, rows: [{ ...paper, href: "/hot/papers/2", name: "老论文" }], fresh: [paper] },
      today: [{ kind: "drugs", name: "Alphamab", href: drugs[0]!.href, why: "药物 · 最近要出结果", text: "3 期 ALPHA 预计 2027-03 出主要结果。" }],
    };
  }
  if (url.pathname === "/api/site/pool") {
    return { filters: { channel: "all", category: null, tag: null, q: url.searchParams.get("q"), tab: "time" }, items: [], tagTopics: {}, page: 1, pageCount: 1, total: 0, todayCount: 0, freshness: at };
  }
  if (url.pathname === "/api/ai4s-hot/search") {
    if (searchFails) { res.statusCode = 500; return { code: "error" }; }
    return [{ kind: "model", name: "AlphaFold 3", href: "/hot/models/alphafold3", kicker: "Google DeepMind · 结构预测" }];
  }
});

let web: WebServer;
before(async () => { web = await startWebServer(api); });
after(async () => { await web.stop(); });

test("药物栏：前三、方向、看点日历和今天值得看都在服务端渲染出来", async () => {
  const html = await (await fetch(`${web.origin}/hot?tab=drugs`)).text();
  for (const text of ["Alphamab", "Betaglutide", "Gammacept", "哪个方向最热", "接下来要看的", "3 期 ALPHA", "今天值得看", "评分是怎么算的"]) assert.ok(html.includes(text), text);
});

test("方向筛选写在网址里：只看肿瘤，名次仍是总榜的名次", async () => {
  const html = await (await fetch(`${web.origin}/hot?tab=drugs&dir=${encodeURIComponent("肿瘤")}`)).text();
  assert.ok(html.includes("Gammacept") && html.includes("Alphamab"));
  assert.ok(!html.includes(">Betaglutide<"), "代谢的药被筛掉");
  assert.ok(html.includes("NO.<!-- -->03") || html.includes("NO.03"), "Gammacept 仍标总榜第 3");
});

test("研究榜出错时，热点榜照常打开，「动态」不受影响", async () => {
  boardFails = true;
  try {
    const res = await fetch(`${web.origin}/hot`);
    assert.equal(res.status, 200);
    assert.ok((await res.text()).includes("暂时没有热点"));
    const drugsTab = await (await fetch(`${web.origin}/hot?tab=drugs`)).text();
    assert.ok(drugsTab.includes("这一栏还在整理"));
  } finally {
    boardFails = false;
  }
});

test("论文栏列出近 90 天新发表，模型栏最下面列出候选模型和两个按钮", async () => {
  const papers = await (await fetch(`${web.origin}/hot?tab=papers`)).text();
  for (const text of ["近 90 天新发表", "新模型读病理切片", "2 个新闻源提到"]) assert.ok(papers.includes(text), text);
  const models = await (await fetch(`${web.origin}/hot?tab=models`)).text();
  for (const text of ["候选模型", "DemoFold", "加入榜单", "不要", "ESM-2"]) assert.ok(models.includes(text), text);
});

test("搜索结果页最上面列出名字对得上的档案；档案接口出错时搜索照常打开", async () => {
  const html = await (await fetch(`${web.origin}/all?q=AlphaFold`)).text();
  assert.ok(html.includes("档案") && html.includes("/hot/models/alphafold3"), "档案一组");
  searchFails = true;
  try {
    const res = await fetch(`${web.origin}/all?q=AlphaFold`);
    assert.equal(res.status, 200);
    assert.ok(!(await res.text()).includes("/hot/models/alphafold3"));
  } finally {
    searchFails = false;
  }
});
