import assert from "node:assert/strict";
import test from "node:test";
import { groupStudies, type StudyRecord } from "../facts.ts";
import { leadMatches } from "../drugs.ts";

const trial = (nctId: string, title: string, names: string[], others: string[] = []) => ({
  nctId, title, officialTitle: "", lead: "", phases: ["PHASE1"], conditions: [], updated: "2026-01-01",
  interventions: names.map((name) => ({ type: "DRUG", name, others })),
}) as unknown as StudyRecord;
const named = (...trials: StudyRecord[]) => groupStudies(trials).map((group) => [group.name, group.studies.length]);

test("lead sponsor matching keeps the company and its named subsidiaries, and drops lookalikes", () => {
  assert.equal(leadMatches("insilico", "InSilico Medicine Hong Kong Limited", []), true);
  assert.equal(leadMatches("insilico", "Insilico Medicine Shanghai", []), true);
  assert.equal(leadMatches("insilico", "Shanghai General Hospital", []), false);
  assert.equal(leadMatches("merck", "Merck KGaA", []), false);
  assert.equal(leadMatches("merck", "Merck Sharp & Dohme LLC", []), true);
  assert.equal(leadMatches("merck", "Merck", []), false);
  assert.equal(leadMatches("roche", "Genentech, Inc.", []), true);
});

test("安慰剂、对照药、联合用药和化疗底子都不算这家公司的药", () => {
  assert.deepEqual(named(trial("NCT1", "Study of ISM5411", ["ISM5411 tablets or placebo", "Placebo"]), trial("NCT2", "ISM-5411 in UC", ["ISM-5411 tablets"])).map((row) => row[1]), [2]);
  assert.deepEqual(named(trial("NCT1", "Study of ISM5939 With Pembrolizumab in Solid Tumors", ["Cisplatin", "Pembrolizumab", "ISM5939 tablets"])), [["ISM5939", 1]]);
  assert.deepEqual(named(trial("NCT1", "Ivonescimab With Docetaxel in Lung Cancer", ["Ivonescimab, docetaxel", "docetaxel"]), trial("NCT2", "Ivonescimab SC in Lung Cancer", ["Ivonescimab SC 300 mg"])), [["Ivonescimab", 1]]);
  assert.deepEqual(named(trial("NCT1", "Platinum-based chemotherapy", ["platinum-based chemotherapy"])), []);
  assert.deepEqual(named(trial("NCT1", "Effect of rifampicin on SHR-2005", ["Rifampicin", "SHR-2005"])), [["SHR-2005", 1]]);
});

test("别名写明是同一个药的并在一起，放射标记和剂型不算新药，多药组合不算一个药", () => {
  assert.deepEqual(named(
    trial("NCT1", "A Study of LY3537982", ["LY3537982"], ["Olomorasib"]),
    trial("NCT2", "A Study of Olomorasib", ["Olomorasib"]),
    trial("NCT3", "Absorption of [14C]-LY3537982", ["[14C]-LY3537982"]),
    trial("NCT4", "SHR-1316 plus chemo", ["SHR-1316、Chemotherapeutic"]),
  ), [["Olomorasib", 3]]);
  assert.deepEqual(named(trial("NCT1", "EXS21546", ["EXS21546"]), trial("NCT2", "EXS21546", ["EXS21546 Granule in Capsule"]), trial("NCT3", "EXS21546", ["EXS21546 Powder for Oral Suspension"])), [["EXS21546", 3]]);
  assert.deepEqual(named(trial("NCT1", "Mim8", ["NNC0365-3769 (Mim8)"]), trial("NCT2", "Mim8", ["Mim8"])).map((row) => row[1]), [2]);
  assert.deepEqual(named(trial("NCT1", "Itepekimab", ["Itepekimab SAR440340"]), trial("NCT2", "Itepekimab", ["Itepekimab (SAR440340)"])), [["Itepekimab", 2]]);
});
