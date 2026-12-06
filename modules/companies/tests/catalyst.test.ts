import assert from "node:assert/strict";
import test from "node:test";
import { catalystsOf, type TrialDate } from "../catalyst.ts";
import { calendarOf, graphOf, RELATION_SIDE, relationsOf, todayPicks } from "../hot.ts";

const trial = (nctId: string, phase: string, status: string, primary: string, primaryType: string, extra: Partial<TrialDate> = {}): TrialDate => ({
  nctId, phases: [phase], acronym: "", status, primary, primaryType, hasResults: false, published: false, ...extra,
});

test("下一个看点：期别高的在前；收完数据没结果的、过期没更新的、还没到的分开标", () => {
  const out = catalystsOf([
    trial("A", "PHASE2", "RECRUITING", "2027-03", "ESTIMATED"),
    trial("B", "PHASE3", "ACTIVE_NOT_RECRUITING", "2027-06", "ESTIMATED", { acronym: "TRIUMPH-8" }),
    trial("C", "PHASE3", "ACTIVE_NOT_RECRUITING", "2026-08-27", "ACTUAL"),
    trial("D", "PHASE3", "RECRUITING", "2026-11", "ESTIMATED"),
  ], "2026-12-05");
  assert.deepEqual(out.map((item) => [item.nctId, item.kind, item.date]), [["C", "awaiting", "2026-08"], ["D", "overdue", "2026-11"], ["B", "upcoming", "2027-06"], ["A", "upcoming", "2027-03"]]);
  assert.equal(out[2]!.label, "3 期 TRIUMPH-8");
});

test("有结果、挂了论文、停掉了、拖太久的都不算看点", () => {
  assert.deepEqual(catalystsOf([
    trial("A", "PHASE3", "COMPLETED", "2026-08", "ACTUAL", { hasResults: true }),
    trial("B", "PHASE3", "COMPLETED", "2026-08", "ACTUAL", { published: true }),
    trial("C", "PHASE3", "TERMINATED", "2027-08", "ESTIMATED"),
    trial("D", "PHASE3", "COMPLETED", "2024-01", "ACTUAL"),
    trial("E", "PHASE3", "RECRUITING", "2025-06", "ESTIMATED"),
    trial("F", "EARLY_PHASE1", "RECRUITING", "", "ESTIMATED"),
  ], "2026-12-05"), []);
});

test("看点日历：每个药一个，该出没见到的和一年内要出的，按日子排", () => {
  const row = (name: string, next?: { date: string; kind: "awaiting" | "overdue" | "upcoming" }) => ({
    name, href: name, kicker: "", facts: [], basis: [], score: 0, scoreNote: "", direction: "",
    next: next && { ...next, phase: 3, label: "3 期", note: "", nctId: name },
  });
  const out = calendarOf([row("a", { date: "2027-06", kind: "upcoming" }), row("b"), row("c", { date: "2028-01", kind: "upcoming" }), row("d", { date: "2026-08", kind: "awaiting" })], "2026-12-05");
  assert.deepEqual(out.map((item) => item.name), ["d", "a"]);
});

test("引用关系只按参考文献里的作品号对，不猜名字", () => {
  const graph = graphOf(
    [{ id: "p1", work: "W1", refs: ["W100", "W2", "W999"] }, { id: "p2", work: "W2", refs: ["W100", "W2"] }],
    [{ id: "alphafold2", work: "W100" }, { id: "esm2", work: "W200" }],
  );
  assert.deepEqual(graph.models.get("p1"), ["alphafold2"]);
  assert.deepEqual(graph.papers.get("p1"), ["p2"]);
  assert.equal(graph.papers.get("p2"), undefined, "引用自己不算");
  assert.deepEqual(graph.citedBy.get("alphafold2"), ["p1", "p2"]);
  assert.deepEqual(graph.citedBy.get("p2"), ["p1"]);
  assert.equal(graph.citedBy.get("esm2"), undefined);
});

test("今天三件事：药挑三个月内要出结果里分最高的，模型挑涨得最快的，论文挑近三个月发表里分最高的", () => {
  const row = (name: string, score: number, extra = {}) => ({ name, href: `/${name}`, kicker: "Nature · 2026-11", facts: [], basis: [], score, scoreNote: "", direction: "", ...extra });
  const list = (...rows: ReturnType<typeof row>[]) => ({ rows, directions: [] });
  const event = (name: string, date: string, kind: "upcoming" | "awaiting" | "overdue") => ({ name, href: `/${name}`, date, kind, phase: 3, label: "3 期 X", note: "", nctId: name });
  const picks = todayPicks({
    drugs: { ...list(row("早", 50), row("高", 90), row("远", 99)), upcoming: [event("早", "2026-12", "upcoming"), event("高", "2027-02", "upcoming"), event("远", "2027-09", "upcoming")] },
    models: list(
      row("稳", 90, { trend: [{ year: 2025, count: 1000 }, { year: 2026, count: 1000, projected: 1100 }] }),
      row("快", 70, { trend: [{ year: 2025, count: 200 }, { year: 2026, count: 500, projected: 600 }] }),
      row("小", 60, { trend: [{ year: 2025, count: 5 }, { year: 2026, count: 90, projected: 99 }] }),
    ),
    papers: list(row("旧", 90, { date: "2026-03-01" }), row("新", 60, { date: "2026-10-01", summary: "结果一。结果二。" })),
  }, "2026-12-05");
  assert.deepEqual(picks.map((pick) => pick.name), ["高", "快", "新"]);
  assert.equal(picks[0]!.text, "3 期 X 预计 2027-02 出主要结果。");
  assert.match(picks[1]!.text, /比 2025 年多 200%/);
  assert.equal(picks[2]!.text, "Nature · 2026-11：结果一。");
});

test("关系图：本条两边的条目之间互相用到的也连上；每边画不下的放进 more", () => {
  const link = (id: string) => ({ name: id, how: "", href: `/hot/papers/${id}` });
  const down = Array.from({ length: RELATION_SIDE + 2 }, (_, index): [ReturnType<typeof link>, "cites"] => [link(`p${index}`), "cites"]);
  const uses = new Map([["/hot/papers/p1", [{ href: "/hot/papers/p0", kind: "cites" as const }, { href: "/hot/models/self", kind: "cites" as const }, { href: "/hot/papers/p13", kind: "cites" as const }]]]);
  const map = relationsOf({ name: "本条", href: "/hot/models/self" }, [[{ name: "榜外", how: "", href: null }, "builds"]], down, (href) => uses.get(href) ?? []);
  assert.equal(map.nodes.filter((node) => node.side === "down").length, RELATION_SIDE);
  assert.deepEqual(map.more.map((item) => item.name), ["p12", "p13"]);
  assert.deepEqual(map.edges.find((edge) => edge.from === "榜外"), { from: "榜外", to: "/hot/models/self", kind: "builds" });
  // p1 引用 p0：连上；引用本条：已经有了，不重复；引用 p13：没画进图，不连。
  const between = map.edges.filter((edge) => edge.from !== "/hot/models/self" && edge.to !== "/hot/models/self");
  assert.deepEqual(between, [{ from: "/hot/papers/p0", to: "/hot/papers/p1", kind: "cites" }]);
  assert.equal(map.edges.length, 1 + RELATION_SIDE + 1);
});

test("试验示意图只用登记字段：延伸期不算一组，对照组标出来，主要终点翻不成中文就照抄英文", async () => {
  const { trialScheme } = await import("../facts.ts");
  const study = {
    nctId: "NCT1", lead: "", interventions: [], officialTitle: "", title: "", status: "COMPLETED", phases: ["PHASE3"], conditions: [], start: null, startType: null, end: null, endType: null, updated: "",
    enrollment: 402, allocation: "RANDOMIZED", model: "PARALLEL", masking: "DOUBLE",
    arms: [
      { label: "Drug 8 mg", type: "EXPERIMENTAL", description: "" },
      { label: "Placebo", type: "PLACEBO_COMPARATOR", description: "" },
      { label: "Open-label Extension", type: "EXPERIMENTAL", description: "" },
    ],
    inclusion: "", exclusion: "", primary: [{ measure: "Change in Something Unusual", timeFrame: "Week 48" }], secondary: [], sites: [], officials: [], plots: [], counts: "", pmids: [],
  };
  const scheme = trialScheme(study, "", "肥胖");
  assert.equal(scheme?.arms.length, 2);
  assert.deepEqual(scheme?.arms[1], { label: "安慰剂", role: "安慰剂对照", control: true });
  assert.match(scheme!.split, /^随机分组/);
  assert.equal(scheme?.weeks, "48");
  assert.ok(scheme?.primary);
  assert.equal(trialScheme({ ...study, arms: [] }, "", ""), null);
  assert.equal(trialScheme({ ...study, allocation: null, masking: null }, "", "")?.split, "");
  assert.equal(trialScheme({ ...study, allocation: "NON_RANDOMIZED", masking: null }, "", "")?.split, "不随机分组");
});

test("登记里的负责人：部门、公司、客服电话不当人名", async () => {
  const { isPerson } = await import("../facts.ts");
  for (const name of ["Call 1-877-CTLILLY (1-877-285-4559) or 1-317-615-4559 Mon - Fri 9 AM - 5 PM Eastern time", "Clinical Transparency (dept. 2834)", "Global Clinical Registry (GCR, 1452)", "Janssen Research & Development, LLC Clinical Trial", "Medical Director Clinical Science", "GSK Clinical Trials", "Study Director Study Director"]) assert.equal(isPerson(name), false, name);
  for (const name of ["Shiyue NA Li, Medical Doctor", "Tamer Coskun", "Li Yan Study Principal Investigator"]) assert.equal(isPerson(name), true, name);
});

test("组名翻常见词，药名和剂量照原样", async () => {
  const { armZh } = await import("../facts.ts");
  assert.equal(armZh("Ph 3: SOC Trifluridine and Tipiracil + Bevacizumab"), "标准治疗 Trifluridine and Tipiracil + Bevacizumab");
  assert.equal(armZh("Retatrutide Dose 3"), "Retatrutide 剂量 3");
  assert.equal(armZh("Arm A: Bleximenib and Venetoclax (VEN) + Azacitidine (AZA)"), "A 组: Bleximenib and Venetoclax (VEN) + Azacitidine (AZA)");
  assert.equal(armZh("Placebo"), "安慰剂");
  assert.equal(armZh("Cohort 1: BMS-986527 monotherapy"), "队列 1: BMS-986527 单药");
  assert.equal(armZh("REC-994 400 mg"), "REC-994 400 mg");
  assert.equal(armZh("SHR-A2102 group"), "SHR-A2102 组");
  assert.equal(armZh("Investigator-selected therapy"), "研究者选择");
});
