import assert from "node:assert/strict";
import test from "node:test";
import { approvedNames, conditionZh, criteriaZh, designLine, fdaMatches, gateText, listable, matchesApproved, outcomeZh, phaseLine, proseZh, resultPlots, siteLine, unsupportedNumber, type DatedTrial, type StudyRecord } from "../facts.ts";

test("已上市按 openFDA 的成分名和商品名认，带盐也认得出，4 期和停掉的不算在研", () => {
  const terms = ["OSIMERTINIB MESYLATE", "BARICITINIB", "PROLIA"];
  assert.equal(fdaMatches("Osimertinib", terms), true);
  assert.equal(fdaMatches("Baricitinib Phosphate", terms), true);
  assert.equal(fdaMatches("Prolia", terms), true);
  assert.equal(fdaMatches("INS018_055", terms), false);
  const live: DatedTrial = { phases: ["PHASE3"], status: "RECRUITING", updated: "2026-06-01", start: "2026-06-01", end: "2028-01-01", endType: "ESTIMATED" };
  assert.equal(listable([live], "2026-12-04", true), false);
  assert.equal(listable([{ ...live, phases: ["PHASE4"], status: "COMPLETED" }], "2026-12-04", false), false);
  assert.equal(listable([{ ...live, status: "TERMINATED" }], "2026-12-04", false), false);
  assert.equal(listable([{ ...live, status: "COMPLETED", end: "2024-01-01" }], "2026-12-04", false), false);
  assert.equal(listable([live], "2026-12-04", false), true);
  const names = approvedNames([{ kind: "药物", title: "吡咯替尼附条件获批治疗乳腺癌", en: ["Pyrotinib"] }, { kind: "药物", title: "泽布替尼获FDA加速批准治疗套细胞淋巴瘤", en: ["Zanubrutinib"] }]);
  assert.equal(matchesApproved("Pyrotinib", [], names), true);
  assert.equal(matchesApproved("SHR-1210", ["Camrelizumab"], ["SHR-1210"]), true);
  assert.equal(matchesApproved("INS018_055", ["Rentosertib"], names), false);
  assert.equal(matchesApproved("HR17031", [], ["HR"]), false);
  assert.ok(names.includes("泽布替尼"));
});

test("期别时间从登记日期来：完成的写起止，进行中的写开始和预计结束", () => {
  const studies: DatedTrial[] = [
    { phases: ["PHASE1"], status: "COMPLETED", updated: "2023-01-01", start: "2022-02-21", end: "2022-12-02", endType: "ACTUAL" },
    { phases: ["PHASE2"], status: "COMPLETED", updated: "2025-12-11", start: "2023-06-19", end: "2024-08-08", endType: "ACTUAL" },
    { phases: ["PHASE2"], status: "RECRUITING", updated: "2026-01-01", start: "2024-02-08", end: "2026-02-28", endType: "ESTIMATED" },
    { phases: ["PHASE3"], status: "RECRUITING", updated: "2026-03-01", start: "2026-09-09", end: "2029-10-30", endType: "ESTIMATED" },
  ];
  assert.equal(phaseLine(studies, 1), "2022-02 至 2022-12");
  assert.equal(phaseLine(studies, 2), "2023-06 至 2024-08；2024-02 起，预计 2026-02");
  assert.equal(phaseLine(studies, 3), "2026-09 起，预计 2029-10");
  assert.equal(phaseLine([{ ...studies[0]!, status: "NOT_YET_RECRUITING", start: "2099-01", end: null }], 1), "预计 2099-01 开始");
  assert.equal(phaseLine([{ ...studies[0]!, status: "NOT_YET_RECRUITING", start: "2020-01", end: null }], 1), "原计划 2020-01 开始");
});

test("结果只用登记里的数值，标准差不当成置信区间，升按小数点挪成毫升", () => {
  const plots = resultPlots({
    outcomeMeasuresModule: {
      outcomeMeasures: [
        {
          title: "Absolute Change From Baseline in FVC in L",
          paramType: "MEAN",
          unitOfMeasure: "L",
          timeFrame: "Week 12",
          groups: [{ id: "A", title: "60 mg QD" }, { id: "B", title: "Placebo" }],
          classes: [{ categories: [{ measurements: [
            { groupId: "A", value: "0.0984", spread: "0.14113" },
            { groupId: "B", value: "-0.0203", spread: "0.183" },
          ] }] }],
        },
        {
          title: "With limits",
          paramType: "MEAN",
          unitOfMeasure: "mL",
          groups: [{ id: "A", title: "Drug" }],
          classes: [{ categories: [{ measurements: [{ groupId: "A", value: "10", lowerLimit: "2", upperLimit: "18" }] }] }],
        },
      ],
    },
  });
  assert.equal(plots[0]!.fromLiters, true);
  assert.equal(plots[0]!.unit, "mL");
  assert.deepEqual(plots[0]!.points.map((point) => [point.text, point.low, point.high]), [["98.4", null, null], ["-20.3", null, null]]);
  assert.deepEqual([plots[1]!.points[0]!.low, plots[1]!.points[0]!.high], [2, 18]);
});

test("四盲写进试验设计，不会被当成没有设盲", () => {
  const study = {
    allocation: "RANDOMIZED",
    masking: "QUADRUPLE",
    model: "PARALLEL",
    arms: [
      { label: "Drug", type: "EXPERIMENTAL", description: "taken for 52 weeks" },
      { label: "Placebo", type: "PLACEBO_COMPARATOR", description: "" },
    ],
    primary: [{ measure: "FVC", timeFrame: "" }],
  } as StudyRecord;
  assert.equal(designLine(study), "随机、四盲、安慰剂对照，2 组平行，用药 52 周");
  assert.equal(designLine({ ...study, masking: "DOUBLE" }), "随机、双盲、安慰剂对照，2 组平行，用药 52 周");
});

test("入组排除和终点用中文，专业名词保留，译不出的英文不照抄", () => {
  const inclusion = [
    "1. Male or female patients aged ≥40 years based on the date of the written informed consent form",
    "2. Diagnosis of IPF as defined by American Thoracic Society guidelines",
    "3. In a stable condition and suitable for study participation",
    "4. Subjects with background pirfenidone or nintedanib may be enrolled if their regimen has been stable for > 8 weeks",
    "1. FVC ≥40% predicted of normal",
    "2. DLCO corrected for Hgb ≥25% and <80% predicted of normal.",
    "3. forced expiratory volume in the first second/FVC (FEV1/FVC) ratio >0.7 based on pre-bronchodilator value",
  ].join("\n");
  const exclusion = [
    "1. Acute IPF exacerbation within 4 months prior to Visit 1",
    "2. Patients who are unwilling to refrain from smoking within 3 months prior to screening",
    "3. Female patients who are pregnant or nursing",
    "4. Abnormal ECG findings",
    "Other protocol inclusion and exclusion criteria may apply.",
  ].join("\n");
  const included = criteriaZh(inclusion);
  const excluded = criteriaZh(exclusion);
  assert.match(included, /40 岁以上/);
  assert.match(included, /确诊 IPF/);
  assert.match(included, /病情稳定/);
  assert.match(included, /FVC ≥ 预计值 40%/);
  assert.match(included, /DLCO 为预计值的 25%–80%/);
  assert.match(included, /FEV1\/FVC > 0\.7/);
  assert.match(included, /超过 8 周/);
  assert.equal(/\b(patients|criteria|years)\b/i.test(included), false);
  assert.match(excluded, /4 个月内急性加重/);
  assert.match(excluded, /3 个月内不能戒烟/);
  assert.match(excluded, /妊娠或哺乳/);
  assert.match(excluded, /心电图异常/);
  assert.equal(excluded.includes("may apply"), false);
  assert.equal(outcomeZh("Percentage of Participants Who Had at Least 1 Treatment-emergent Adverse Event (TEAE)"), "至少出现一次治疗期不良事件的患者比例");
  assert.equal(outcomeZh("Dose-limiting toxicities (DLTs) occurrence"), "剂量限制性毒性（DLT）的发生率");
  assert.equal(outcomeZh("Some endpoint we do not know how to say"), "");
  assert.equal(conditionZh("Idiopathic Pulmonary Fibrosis (IPF)"), "特发性肺纤维化");
  assert.equal(conditionZh("Advanced Solid Tumor"), "晚期实体瘤");
  assert.equal(conditionZh("Healthy Volunteers"), "");
  assert.equal(conditionZh("A disease we should not guess"), "");
});

test("解读里的英文标题和网址不进入页面", () => {
  const summary = '论文称安全、耐受良好。另有一篇编辑来信，题为 "Artificial intelligence in the development of Rentosertib: A novel TNIK inhibitor."，材料未给出其内容。后者经 http://www.chinadrugtrials.org.cn/ 访问。';
  const text = proseZh(summary);
  assert.match(text, /安全、耐受良好/);
  assert.match(text, /材料未给出其内容/);
  assert.equal(text.includes("Artificial"), false);
  assert.equal(text.includes("http"), false);
  assert.equal(proseZh("ISM9528 是口服药，材料未说明其针对的疾病。"), "ISM9528 是口服药。");
});

test("解读里的数字必须在材料里原样出现", () => {
  const material = "来源 NCT05938920\n人数 71\n0.0984 -0.0203";
  assert.equal(unsupportedNumber("98.4", material), "98.4");
  assert.equal(unsupportedNumber("71 人", material), null);
  assert.equal(gateText("这项试验有 71 人。肺活量增加 98.4。", material), "这项试验有 71 人。");
  assert.equal(unsupportedNumber("3,600 万个细胞", "embedding 36 million cells"), null);
  assert.equal(gateText("Lp(a) 下降 85.71%。", "Lp(a) fell 85.71%"), "Lp(a) 下降 85.71%。");
  assert.equal(unsupportedNumber("15 亿", "1.5 billion"), null);
  assert.equal(unsupportedNumber("3,700 万个细胞", "embedding 36 million cells"), "3700");
  assert.equal(gateText("它抑制 TNIK。试验号是 NCT05938920。", material), "试验号是 NCT05938920。");
  assert.equal(gateText("材料显示，试验有 71 人（randomized trial）。材料未说明机制。", material), "试验有 71 人。");
});

test("医院所在国家写中文", () => {
  const site = (country: string) => ({ facility: "A", city: "", country });
  assert.equal(siteLine([site("United States"), site("South Korea")]), "美国、韩国 2 家医院");
  assert.equal(siteLine([site("China")]), "中国 1 家医院");
});
