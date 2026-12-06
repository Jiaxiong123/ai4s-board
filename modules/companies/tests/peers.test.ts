import assert from "node:assert/strict";
import test from "node:test";
import { conditionKey, neighborsOf, type DrugEntry } from "../peers.ts";

test("适应症配对去掉晚期、转移这类修饰词；太笼统的不拿来配对", () => {
  assert.equal(conditionKey("Advanced Hepatocellular Carcinoma (HCC)"), "hepatocellular carcinoma");
  assert.equal(conditionKey("Metastatic Hepatocellular Carcinoma"), "hepatocellular carcinoma");
  assert.equal(conditionKey("Advanced Solid Tumors"), "");
  assert.equal(conditionKey("Healthy Volunteers"), "");
});

test("竞品：别家、同期别、适应症对得上，写了疗效的在前；同公司的另列", () => {
  const drug = (slug: string, key: string, phase: number, conditions: string[], effect = ""): DrugEntry => ({ slug, key, phase, conditions, effect, name: key, href: `/topics/${slug}/drugs/${key}`, company: slug, condition: conditions[0] ?? "" });
  const list = [
    drug("a", "self", 3, ["Obesity", "Advanced Solid Tumors"]),
    drug("a", "sibling", 2, ["Type 2 Diabetes"]),
    drug("b", "rival", 3, ["Obesity"]),
    drug("c", "better", 3, ["obesity"], "体重下降 20%"),
    drug("d", "early", 2, ["Obesity"]),
    drug("e", "tumor", 3, ["Solid Tumors"]),
    drug("f", "both", 3, ["Obesity", "Type 2 Diabetes"]),
  ];
  list[0]!.conditions.push("Type 2 Diabetes");
  const near = neighborsOf(list, "a", "self");
  assert.deepEqual(near.rivals.map((item) => item.name), ["both", "better", "rival"]);
  assert.equal(near.rivals[0]!.condition, "Obesity、Type 2 Diabetes");
  assert.deepEqual(near.sameCompany.map((item) => item.name), ["sibling"]);
  assert.deepEqual(neighborsOf(list, "x", "none"), { sameCompany: [], rivals: [] });
});
