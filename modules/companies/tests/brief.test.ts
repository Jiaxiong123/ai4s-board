import assert from "node:assert/strict";
import test from "node:test";
import { briefMaterial, briefsAllowed, checked, flattenBrief, writingRules } from "../brief.ts";
import { hasPublisherFigures, piiOf } from "../refresh.ts";

test("写稿规则从 skill 蒸馏版读入，弱模型看到的是同一份", () => {
  const rules = writingRules();
  assert.match(rules, /特发性肺纤维化/);
  assert.match(rules, /范文只学写法/);
});

test("解读每天的次数按调用算，不按写成的条数算", () => {
  assert.equal(briefsAllowed(250, 0, 900), false);
  assert.equal(briefsAllowed(249, 870, 900), false);
  assert.equal(briefsAllowed(249, 869, 900), true);
  assert.equal(briefsAllowed(0, 0, null), true);
});

test("旧解读的重写只用全天额度的前八成，第一次写的不受这道线", () => {
  assert.equal(briefsAllowed(10, 599, 750, 250, true), true);
  assert.equal(briefsAllowed(10, 600, 750, 250, true), false);
  assert.equal(briefsAllowed(10, 600, 750, 250, false), true);
  assert.equal(briefsAllowed(10, 720, 750, 250, false), false);
});

test("嵌套的解读收成扁平字段，截断的对象留下已经写完的部分", () => {
  const nested = flattenBrief(JSON.stringify({ ism3412: { intro: { value: "口服药，治实体瘤。" }, indications: [{ en: "solid tumors", zh: "实体瘤" }], design: [] } })) as { intro: string; indications: Array<{ zh: string }> };
  assert.equal(nested.intro, "口服药，治实体瘤。");
  assert.equal(nested.indications[0]!.zh, "实体瘤");
  const cut = flattenBrief('{"intro":"一句话","design":{"steps":["靶点是 TNIK"]},"trials":[{"title":"被截断') as { intro: string; design: string[] };
  assert.equal(cut.intro, "一句话");
  assert.deepEqual(cut.design, ["靶点是 TNIK"]);
});

test("图注按顺序对上，个数不对就都不要", () => {
  const data = { intro: "", effect: "", effectNote: "", chart: "", problem: "", problemNote: "", what: "", design: [], innovation: "", summary: "", indications: [], inclusion: ["18 岁以上。", "99 岁以下"], exclusion: [], primary: [], secondary: [], figures: ["入组和分组"] };
  assert.deepEqual(checked(data, "图 Fig. 1 Trial profile", "NCT1").figures, [{ en: "Fig. 1 Trial profile", zh: "入组和分组" }]);
  assert.deepEqual(checked(data, "入组 18 years", "NCT1").trial?.inclusion, ["18 岁以上"]);
  assert.deepEqual(checked(data, "图 Fig. 1 A\n图 Fig. 2 B", "NCT1").figures, []);
});

test("出版社图片服务器上取来的图 1 只有图名，不进给模型的材料，药物解读不会为它重写", () => {
  const paper = { title: "Trial", journal: "Lancet", abstract: "Abstract.", pmid: "1", doi: "10.1016/x", passages: "" };
  const plain = briefMaterial([], [{ ...paper, figures: [] }]);
  assert.equal(briefMaterial([], [{ ...paper, figures: [{ caption: "Fig. 1", url: "u", source: "Lancet" }, { caption: "Graphical abstract", url: "g", source: "Lancet" }] }]), plain);
  assert.notEqual(briefMaterial([], [{ ...paper, figures: [{ caption: "Figure 1. Trial profile", url: "u", source: "Lancet" }] }]), plain);
});

test("Elsevier 的 PII 从 Crossref 的编号里认出来；Nature 系和 Elsevier 的 DOI 才去出版社找图", () => {
  assert.equal(piiOf(["S0140-6736(25)02464-X", "10.1016/S0140-6736(25)02464-X"]), "S014067362502464X");
  assert.equal(piiOf(["S0092867425013121"]), "S0092867425013121");
  assert.equal(piiOf(["10.1126/science.abc"]), null);
  assert.equal(hasPublisherFigures("10.1016/j.cell.2025.11.016"), true);
  assert.equal(hasPublisherFigures("10.1038/s41591-025-04060-4"), true);
  assert.equal(hasPublisherFigures("10.1126/science.adz4433"), false);
});
