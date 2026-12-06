import assert from "node:assert/strict";
import test from "node:test";
import { candidateScore, candidateWhy, checkedDraft, modelId, reposIn } from "../candidates.ts";

test("从文字里认出 GitHub 仓库，统一成小写，不认组织页和话题页", () => {
  assert.deepEqual(reposIn("Code: https://github.com/SongLab-Cal/PEINT. Data at github.com/orgs/foo and https://github.com/a/b.git"), ["songlab-cal/peint", "a/b"]);
  assert.deepEqual(reposIn("见 github.com/topics/protein"), []);
});

test("候选门槛：收藏 300、榜上 2 篇论文引用、2 条新闻，满足一条才列", () => {
  assert.equal(candidateScore({ stars: 299, citedBy: 1, news: 1 }), null);
  assert.ok((candidateScore({ stars: 300, citedBy: 0, news: 0 }) ?? 0) > 0);
  assert.ok((candidateScore({ stars: null, citedBy: 2, news: 0 }) ?? 0) > 0);
  assert.ok((candidateScore({ stars: null, citedBy: 0, news: 2 }) ?? 0) > 0);
  assert.equal(candidateScore({ stars: 5000, citedBy: 5, news: 3 }), 100);
  assert.equal(candidateWhy({ stars: 1200, citedBy: 0, news: 2 }), "GitHub 1,200 收藏 · 2 条新闻提到");
});

test("草稿只留能核对的：不是模型的不要，方向和建在谁上面只能用名单里有的", () => {
  const known = new Set(["esm2"]);
  assert.equal(checkedDraft({ isModel: false, name: "X", org: "", field: "", does: "", buildsOn: [] }, known, ""), null);
  const draft = checkedDraft({ isModel: true, name: " AbBind ", org: "", field: "抗体", does: "预测抗体和抗原能否结合", buildsOn: [{ id: "esm2", how: "微调" }, { id: "made-up", how: "" }] }, known, "10.1/x");
  assert.deepEqual(draft, { name: "AbBind", org: "", field: "其他", does: "预测抗体和抗原能否结合", buildsOn: [{ id: "esm2", how: "微调" }], mention: "10.1/x" });
});

test("名单 id：小写、连字符，重了加数字", () => {
  assert.equal(modelId("Boltz-2", new Set()), "boltz-2");
  assert.equal(modelId("ESM 3", new Set(["esm-3"])), "esm-3-2");
  assert.equal(modelId("蛋白模型", new Set()), "model");
});

test("候选按钮只有本机访客能点：接口从本机连进来，网页代理转来的访客也是本机", async () => {
  const { localVisitor } = await import("../candidates.ts");
  assert.equal(localVisitor("127.0.0.1", "127.0.0.1"), true);
  assert.equal(localVisitor("::ffff:127.0.0.1", "::1"), true);
  assert.equal(localVisitor("127.0.0.1", undefined), true);
  assert.equal(localVisitor("127.0.0.1", "192.168.1.20"), false);
  assert.equal(localVisitor("172.18.0.3", "127.0.0.1"), false);
  assert.equal(localVisitor(undefined, "127.0.0.1"), false);
});

test("加入的名单按库里的候选整份生成：名单里已有的仓库不重复，id 不撞，早先草稿的 doi 只当来源", async () => {
  const { addedEntries } = await import("../candidates.ts");
  const draft = (name: string, extra = {}) => ({ name, org: "", field: "结构预测", does: "", buildsOn: [], ...extra });
  const out = addedEntries([
    { repo: "lab/alpha", draft: draft("AlphaFold 2") },
    { repo: "lab/new", draft: draft("ESM 3", { doi: "10.1/old" }) },
    { repo: "lab/new2", draft: draft("ESM 3", { mention: "10.1/new" }) },
    { repo: "lab/none", draft: null },
  ], [{ id: "alphafold2", repo: "Lab/Alpha" }, { id: "esm-3", repo: "x/y" }]) as Array<{ id: string; doi: string; sources: string[] }>;
  assert.deepEqual(out.map((item) => item.id), ["esm-3-2", "esm-3-3"]);
  assert.deepEqual(out.map((item) => item.doi), ["", ""]);
  assert.deepEqual(out[0]!.sources, ["https://github.com/lab/new", "https://doi.org/10.1/old"]);
});
