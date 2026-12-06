import assert from "node:assert/strict";
import test from "node:test";
import { areaOf, checkedPaper, citationGrowth, compared, drugScore, freshQuery, freshScore, interestWords, listOf, matchWords, modelScore, yearTrend, monthlyCitations, paperField, paperQuery, recentCitations, yearAgo } from "../hot.ts";
import { matchRank } from "../find.ts";

test("药物评分：比对照好的排前面，被引用再多也补不回差不多的疗效", () => {
  const better = drugScore({ verdict: "better", randomized: true, cited: 276, phase: 3 });
  const similar = drugScore({ verdict: "similar", randomized: true, cited: 1894, phase: 3 });
  assert.ok(better.score > similar.score, `${better.score} > ${similar.score}`);
  assert.equal(drugScore({ verdict: "better", randomized: true, cited: 2000, phase: 3 }).score, 100);
  assert.equal(drugScore({ verdict: "worse", randomized: false, cited: 0, phase: 0 }).score, 0);
  assert.match(better.scoreNote, /^好于对照 40 \+ 随机对照 15 \+ 3 期 15 \+ 被引用 \d+$/);
});

test("方向热度只算这个方向分最高的 5 条，条数多的不占便宜", () => {
  const row = (direction: string, score: number) => ({ name: "", href: "", kicker: "", facts: [], basis: [], score, scoreNote: "", direction });
  const list = listOf([row("肿瘤", 50), row("代谢与肥胖", 90), row("肿瘤", 60)]);
  assert.deepEqual(list.rows.map((item) => item.score), [90, 60, 50]);
  assert.deepEqual(list.directions, [{ name: "肿瘤", score: 110, count: 2 }, { name: "代谢与肥胖", score: 90, count: 1 }]);
  const many = listOf([...Array.from({ length: 8 }, () => row("其他", 10)), row("呼吸", 60)]);
  assert.deepEqual(many.directions, [{ name: "呼吸", score: 60, count: 1 }, { name: "其他", score: 50, count: 8 }]);
});

test("适应症和论文归到方向", () => {
  assert.equal(areaOf("非小细胞肺癌"), "肿瘤");
  assert.equal(areaOf("代谢相关脂肪性肝炎"), "代谢与肥胖");
  assert.equal(areaOf("特发性肺纤维化"), "呼吸");
  assert.equal(areaOf("慢性鼻窦炎伴鼻息肉"), "免疫与炎症");
  assert.equal(areaOf("某种罕见病"), "其他");
  assert.equal(paperField("Merlin: a computed tomography vision-language foundation model\n..."), "病理与医学影像");
  assert.equal(paperField("Performance of a large language model on the reasoning tasks of a physician\n"), "医学大模型与智能体");
  assert.equal(paperField("CellSAM: a foundation model for cell segmentation\n"), "病理与医学影像");
  assert.equal(paperField("Universal cell embedding\nsingle-cell transcriptomic atlases"), "单细胞与组学");
});

test("论文按每月被引用速度算，新论文不吃亏", () => {
  assert.equal(monthlyCitations(70, "2026-01-05", "2026-12-05").toFixed(1), "6.4");
  assert.equal(monthlyCitations(10, "2026-12-01", "2026-12-05"), 10);
  assert.equal(modelScore(15_000, 3, 20_000).score, 100);
  assert.equal(modelScore(15_000, 0.67, 20_000).scoreNote, "被引用 40 + 增速 22 + 收藏 30");
  assert.ok(modelScore(100, null, null).scoreNote.startsWith("被引用"));
});

test("增速：今年按天数折算全年再和去年比；年初拿去年比前年；数太少不算", () => {
  // 12 月 5 日过了 339 天，6,000 次折算全年约 6,460，比去年 4,000 多约 62%。
  assert.equal(citationGrowth({ 2026: 6000, 2025: 4000 }, "2026-12-05")!.toFixed(2), "0.62");
  assert.equal(citationGrowth({ 2026: 10, 2025: 300, 2024: 200 }, "2026-01-20"), 0.5);
  assert.equal(citationGrowth({ 2026: 6000, 2025: 50 }, "2026-12-05"), null);
});

test("年初把去年的被引用也算上", () => {
  assert.deepEqual(recentCitations({ 2026: 100, 2025: 900 }, "2026-12-05"), { label: "今年被引用", count: 100 });
  assert.deepEqual(recentCitations({ 2026: 100, 2025: 900 }, "2026-02-01"), { label: "去年以来被引用", count: 1000 });
});

test("论文只查近一年，不要综述和预印本", () => {
  const query = paperQuery("2026-12-05");
  assert.match(query, /FIRST_PDATE:\[2025-12-05 TO 2026-12-05\]/);
  assert.match(query, /SRC:MED/);
  assert.equal(yearAgo("2028-02-29"), "2027-02-28");
  assert.match(query, /NOT PUB_TYPE:"review"/);
});

test("论文的中文逐字段把关，编出来的数字整条去掉", () => {
  const material = "Universal cell embedding\nNature\nWe embed 36 million cells from eight species.";
  const zh = checkedPaper({ relevant: true, title: "统一编码所有细胞", problem: "要人工标注", problemNote: "", evidence: "3,600 万个细胞", evidenceNote: "在 12 个队列验证", method: "", result: "嵌入了 3600 万个细胞。", limits: "", figures: [] }, material);
  assert.equal(zh.evidence, "3,600 万个细胞");
  assert.equal(zh.evidenceNote, "");
  assert.equal(checkedPaper({ relevant: true, title: "x", problem: "", problemNote: "以前要 5 天", evidence: "", evidenceNote: "y", method: "", result: "", limits: "", figures: [] }, material).problemNote, "");
});

test("疗效数字拆成用药组和对照组两根柱子，对照没写数字就不画", async () => {
  const { effectCompare } = await import("../hot.ts");
  const a = effectCompare("Retatrutide", { value: "体重下降 24.2%", note: "48周，安慰剂组 -2.1%" });
  assert.deepEqual(a, { drug: { label: "Retatrutide", value: 24.2, text: "体重下降 24.2%" }, control: { label: "安慰剂组", value: 2.1, text: "-2.1%" } });
  assert.equal(effectCompare("Pegozafermin", { value: "纤维化改善27%", note: "24周，安慰剂组7%" })?.control.value, 7);
  assert.equal(effectCompare("Tiragolumab", { value: "总生存 23.13 个月", note: "看最长约 54.7 月，对照 16.85 月" })?.control.text, "16.85月");
  assert.equal(effectCompare("Rentosertib", { value: "+98.4 mL", note: "12 周肺活量变化，安慰剂组 −20.3" })?.control.text, "−20.3mL");
  assert.equal(effectCompare("CM326", { value: "鼻息肉评分 -1.2", note: "16 周，安慰剂对照" }), undefined);
  assert.equal(effectCompare("Divarasib", { value: "缓解率 55.6%", note: "随访至少1年，无对照组" }), undefined);
});

test("Nature 系 DOI 推出图 1 地址，别的出版社不推", async () => {
  const { natureFigureUrl } = await import("../hot-media.ts");
  assert.equal(natureFigureUrl("10.1038/s41591-025-04060-4"), "https://media.springernature.com/lw685/springer-static/image/art%3A10.1038%2Fs41591-025-04060-4/MediaObjects/41591_2025_4060_Fig1_HTML.png");
  assert.equal(natureFigureUrl("10.1126/science.adz4433"), null);
});

test("名次和上一次比，方向热度和 7 天内最早那次比；没有记录就不标", () => {
  const row = (href: string, direction: string, score: number) => ({ name: href, href, kicker: "", facts: [], basis: [], score, scoreNote: "", direction });
  const list = listOf([row("a", "肿瘤", 90), row("b", "呼吸", 80), row("c", "肿瘤", 70)]);
  assert.equal(compared(list, []), list);
  const history = [
    { day: "2026-12-01", kind: "drugs", key: "a", rank: 1, score: 50, direction: "肿瘤" },
    { day: "2026-12-04", kind: "drugs", key: "c", rank: 1, score: 95, direction: "肿瘤" },
    { day: "2026-12-04", kind: "drugs", key: "a", rank: 2, score: 85, direction: "肿瘤" },
    { day: "2026-12-04", kind: "drugs", key: "b", rank: 31, score: 10, direction: "呼吸" },
  ];
  const out = compared(list, history);
  // 和 7 天内最早那份（12-01）比：那天只有 a 排第一，b、c 都算新上榜。
  assert.deepEqual(out.rows.map((item) => item.move), [0, "new", "new"]);
  assert.equal(out.since, "2026-12-01");
  assert.deepEqual(out.directions.map((item) => [item.name, item.change]), [["肿瘤", 110], ["呼吸", 80]]);
  const recent = compared(list, history.filter((item) => item.day === "2026-12-04"));
  assert.deepEqual(recent.rows.map((item) => item.move), [1, "new", -2]);
  assert.deepEqual(recent.directions.map((item) => [item.name, item.change]), [["肿瘤", -20], ["呼吸", 70]]);
  const long = listOf(Array.from({ length: 32 }, (_, index) => row(`r${index}`, "肿瘤", 100 - index)));
  const fell = compared(long, [{ day: "2026-12-01", kind: "drugs", key: "r31", rank: 3, score: 99, direction: "肿瘤" }]);
  assert.deepEqual(fell.dropped, [{ name: "r31", href: "r31", rank: 32 }]);
});

test("关注词：一行一组同义词，- 开头排除，英文按整词，不分大小写", () => {
  const words = interestWords("# 说明\n单细胞 / single-cell / scRNA-seq  # 英文\n\n肺癌/NSCLC\n-review\n");
  assert.deepEqual(words, { groups: [["单细胞", "single-cell", "scRNA-seq"], ["肺癌", "NSCLC"]], exclude: ["review"] });
  assert.deepEqual(matchWords(words, "A Single-Cell atlas of nsclc"), ["单细胞", "肺癌"]);
  assert.deepEqual(matchWords(words, "非小细胞肺癌"), ["肺癌"]);
  assert.equal(matchWords(interestWords("protein"), "proteins and proteomics"), undefined);
  assert.equal(matchWords(words, "a single-cell review"), undefined);
  assert.equal(matchWords(interestWords(""), "anything"), undefined);
});

test("近五年被引用，没数的年份是 0；今年折算全年，年初头 60 天不画今年", () => {
  const trend = yearTrend({ 2024: 10, 2026: 339 }, "2026-12-05");
  assert.deepEqual(trend.map((item) => item.count), [0, 0, 10, 0, 339]);
  assert.equal(trend[4]!.projected, 365);
  assert.deepEqual(yearTrend({ 2025: 5, 2026: 1 }, "2026-01-20").map((item) => item.year), [2021, 2022, 2023, 2024, 2025]);
});

test("近 90 天新发表：只取顶刊、不要述评和来信；新闻源报道多的排前面，同样的看期刊和新近", () => {
  const query = freshQuery("2026-12-06");
  assert.match(query, /FIRST_PDATE:\[2026-09-07 TO 2026-12-06\]/);
  assert.match(query, /ISSN:"0028-0836"/);
  assert.match(query, /NOT PUB_TYPE:"letter"/);
  const covered = freshScore(3, 2, "2026-09-10", "2026-12-06");
  const quiet = freshScore(0, 1, "2026-12-05", "2026-12-06");
  assert.ok(covered.score > quiet.score, `${covered.score} > ${quiet.score}`);
  assert.equal(freshScore(5, 1, "2026-12-06", "2026-12-06").score, 100);
  assert.equal(covered.why, "3 个新闻源提到 · 领域顶刊 · 87 天前发表");
  assert.equal(quiet.why, "综合或医学顶刊 · 1 天前发表");
});

test("搜档案：名字一样的最前，开头一样的其次，包含的再次；不分大小写、空格和连字符", () => {
  assert.equal(matchRank("alphafold2", ["AlphaFold 2", "alphafold2"]), 0);
  assert.equal(matchRank("AlphaFold", ["AlphaFold 3"]), 1);
  assert.equal(matchRank("fold", ["AlphaFold 3"]), 2);
  assert.equal(matchRank("Retatrutide", ["LY3437943", "retatrutide"]), 0);
  assert.equal(matchRank("a", ["AlphaFold 3"]), null);
  assert.equal(matchRank("boltz", ["AlphaFold 3"]), null);
});
