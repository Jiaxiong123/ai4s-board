// 盯着的药企和 AI 制药公司。中国还是海外、大药企还是明星公司，都写在这里。
// 主题页按 id 决定分组，不让模型猜。改了这份名单，要同步 industry/topics.json
// 和 industry/prompts 里的预筛、评分（tests/company-watch.standalone.test.ts 会核对）。

export type CompanyRegion = "cn" | "overseas";
export type CompanyKind = "pharma" | "star";

export interface Company {
  id: string;
  /** 中文名，主题页和提示词都用它。 */
  name: string;
  region: CompanyRegion;
  kind: CompanyKind;
  /** 检索和主体识别用的叫法，含中文名。 */
  aliases: string[];
  orgNames: string[];
  /** 卡片上的短名。 */
  displayTag: string;
  /** 英文检索名。 */
  en: string;
  definition: string;
  definitionEn: string;
  /** 标题里出现这些写法时，原文也必须出现。拉丁名用整词。 */
  pattern: RegExp;
}

export const COMPANIES: readonly Company[] = [
  { id: "hengrui", name: "恒瑞医药", region: "cn", kind: "pharma", displayTag: "恒瑞", en: "Hengrui", aliases: ["恒瑞医药", "恒瑞", "Hengrui", "Jiangsu Hengrui"], orgNames: ["恒瑞医药", "江苏恒瑞医药", "Hengrui"], definition: "恒瑞医药的药物进展和重大经营事件。", definitionEn: "Hengrui's drug progress and major corporate events.", pattern: /恒瑞|Hengrui/i },
  { id: "beigene", name: "百济神州", region: "cn", kind: "pharma", displayTag: "百济", en: "BeiGene", aliases: ["百济神州", "百济", "BeiGene", "BeOne Medicines", "BeOne"], orgNames: ["百济神州", "BeiGene", "BeOne Medicines"], definition: "百济神州的药物进展和重大经营事件。", definitionEn: "BeiGene / BeOne's drug progress and major corporate events.", pattern: /百济|BeiGene|\bBeOne\b/i },
  { id: "innovent", name: "信达生物", region: "cn", kind: "pharma", displayTag: "信达生物", en: "Innovent", aliases: ["信达生物", "Innovent"], orgNames: ["信达生物", "Innovent Biologics", "Innovent"], definition: "信达生物的药物进展和重大经营事件。", definitionEn: "Innovent's drug progress and major corporate events.", pattern: /信达生物|Innovent/i },
  { id: "cspc", name: "石药集团", region: "cn", kind: "pharma", displayTag: "石药", en: "CSPC", aliases: ["石药集团", "石药", "CSPC"], orgNames: ["石药集团", "CSPC Pharmaceutical"], definition: "石药集团的药物进展和重大经营事件。", definitionEn: "CSPC's drug progress and major corporate events.", pattern: /石药|\bCSPC\b/i },
  { id: "sino-biopharm", name: "中国生物制药", region: "cn", kind: "pharma", displayTag: "中国生物制药", en: "Sino Biopharmaceutical", aliases: ["中国生物制药", "Sino Biopharm", "Sino Biopharmaceutical"], orgNames: ["中国生物制药", "Sino Biopharmaceutical"], definition: "中国生物制药的药物进展和重大经营事件。", definitionEn: "Sino Biopharmaceutical's drug progress and major corporate events.", pattern: /中国生物制药|Sino Biopharm/i },
  { id: "hansoh", name: "翰森制药", region: "cn", kind: "pharma", displayTag: "翰森", en: "Hansoh", aliases: ["翰森制药", "翰森", "Hansoh"], orgNames: ["翰森制药", "Hansoh Pharma", "Hansoh"], definition: "翰森制药的药物进展和重大经营事件。", definitionEn: "Hansoh's drug progress and major corporate events.", pattern: /翰森|Hansoh/i },
  { id: "fosun-pharma", name: "复星医药", region: "cn", kind: "pharma", displayTag: "复星医药", en: "Fosun Pharma", aliases: ["复星医药", "Fosun Pharma", "Shanghai Fosun"], orgNames: ["复星医药", "上海复星医药", "Fosun Pharma"], definition: "复星医药的药物进展和重大经营事件。", definitionEn: "Fosun Pharma's drug progress and major corporate events.", pattern: /复星医药|Fosun Pharma/i },
  { id: "junshi", name: "君实生物", region: "cn", kind: "pharma", displayTag: "君实", en: "Junshi", aliases: ["君实生物", "君实", "Junshi"], orgNames: ["君实生物", "Junshi Biosciences", "Junshi"], definition: "君实生物的药物进展和重大经营事件。", definitionEn: "Junshi's drug progress and major corporate events.", pattern: /君实|Junshi/i },
  { id: "akeso", name: "康方生物", region: "cn", kind: "pharma", displayTag: "康方", en: "Akeso", aliases: ["康方生物", "康方", "Akeso"], orgNames: ["康方生物", "Akeso"], definition: "康方生物的药物进展和重大经营事件。", definitionEn: "Akeso's drug progress and major corporate events.", pattern: /康方|Akeso/i },
  { id: "wuxi-apptec", name: "药明康德", region: "cn", kind: "pharma", displayTag: "药明康德", en: "WuXi AppTec", aliases: ["药明康德", "WuXi AppTec"], orgNames: ["药明康德", "WuXi AppTec"], definition: "药明康德的药物进展和重大经营事件。", definitionEn: "WuXi AppTec's drug progress and major corporate events.", pattern: /药明康德|WuXi AppTec/i },
  { id: "insilico", name: "英矽智能", region: "cn", kind: "star", displayTag: "英矽智能", en: "Insilico Medicine", aliases: ["英矽智能", "英硅智能", "Insilico Medicine", "Insilico"], orgNames: ["英矽智能", "Insilico Medicine"], definition: "英矽智能的 AI 药物设计和重大经营事件。", definitionEn: "Insilico Medicine's AI drug design and major corporate events.", pattern: /英矽智能|英硅智能|Insilico/i },
  { id: "xtalpi", name: "晶泰科技", region: "cn", kind: "star", displayTag: "晶泰", en: "XtalPi", aliases: ["晶泰科技", "晶泰", "XtalPi"], orgNames: ["晶泰科技", "XtalPi"], definition: "晶泰科技的 AI 药物设计和重大经营事件。", definitionEn: "XtalPi's AI drug design and major corporate events.", pattern: /晶泰|XtalPi/i },
  { id: "metis", name: "剂泰科技", region: "cn", kind: "star", displayTag: "剂泰", en: "METiS", aliases: ["剂泰科技", "剂泰", "METiS"], orgNames: ["剂泰科技", "METiS Therapeutics"], definition: "剂泰科技的 AI 药物设计和重大经营事件。", definitionEn: "METiS's AI drug design and major corporate events.", pattern: /剂泰|\bMETiS\b/i },
  { id: "dp-tech", name: "深势科技", region: "cn", kind: "star", displayTag: "深势", en: "DP Technology", aliases: ["深势科技", "深势", "DP Technology"], orgNames: ["深势科技", "DP Technology"], definition: "深势科技的科学计算、分子模拟和重大经营事件。", definitionEn: "DP Technology's scientific computing and major corporate events.", pattern: /深势科技|深势/ },
  { id: "biomap", name: "百图生科", region: "cn", kind: "star", displayTag: "百图生科", en: "BioMap", aliases: ["百图生科", "BioMap"], orgNames: ["百图生科", "BioMap"], definition: "百图生科的生物基础模型和重大经营事件。", definitionEn: "BioMap's biological models and major corporate events.", pattern: /百图生科|\bBioMap\b/i },
  { id: "helixon", name: "华深智药", region: "cn", kind: "star", displayTag: "华深智药", en: "Helixon", aliases: ["华深智药", "Helixon"], orgNames: ["华深智药", "Helixon"], definition: "华深智药的抗体设计和重大经营事件。", definitionEn: "Helixon's antibody design and major corporate events.", pattern: /华深智药|Helixon/i },
  { id: "molecule-mind", name: "分子之心", region: "cn", kind: "star", displayTag: "分子之心", en: "MoleculeMind", aliases: ["分子之心", "MoleculeMind"], orgNames: ["分子之心", "MoleculeMind"], definition: "分子之心的分子设计和重大经营事件。", definitionEn: "MoleculeMind's molecule design and major corporate events.", pattern: /分子之心|MoleculeMind/i },
  { id: "pharmolix", name: "水木分子", region: "cn", kind: "star", displayTag: "水木分子", en: "PharMolix", aliases: ["水木分子", "PharMolix"], orgNames: ["水木分子", "PharMolix"], definition: "水木分子的生物医药模型和重大经营事件。", definitionEn: "PharMolix's biomedical models and major corporate events.", pattern: /水木分子|PharMolix/i },
  { id: "stonewise", name: "望石智慧", region: "cn", kind: "star", displayTag: "望石智慧", en: "StoneWise", aliases: ["望石智慧", "StoneWise"], orgNames: ["望石智慧", "StoneWise"], definition: "望石智慧的 AI 药物设计和重大经营事件。", definitionEn: "StoneWise's AI drug design and major corporate events.", pattern: /望石智慧|StoneWise/i },
  { id: "mindrank", name: "德睿智药", region: "cn", kind: "star", displayTag: "德睿智药", en: "MindRank", aliases: ["德睿智药", "MindRank"], orgNames: ["德睿智药", "MindRank"], definition: "德睿智药的 AI 药物设计和重大经营事件。", definitionEn: "MindRank's AI drug design and major corporate events.", pattern: /德睿智药|MindRank/i },
  { id: "lilly", name: "礼来", region: "overseas", kind: "pharma", displayTag: "礼来", en: "Eli Lilly", aliases: ["礼来", "Eli Lilly", "Lilly"], orgNames: ["礼来", "Eli Lilly", "Eli Lilly and Company"], definition: "礼来的药物进展、AI 合作和重大经营事件。", definitionEn: "Eli Lilly's drug progress, AI work and major corporate events.", pattern: /礼来|Eli Lilly|\bLilly\b/i },
  { id: "novo-nordisk", name: "诺和诺德", region: "overseas", kind: "pharma", displayTag: "诺和诺德", en: "Novo Nordisk", aliases: ["诺和诺德", "Novo Nordisk"], orgNames: ["诺和诺德", "Novo Nordisk"], definition: "诺和诺德的药物进展和重大经营事件。", definitionEn: "Novo Nordisk's drug progress and major corporate events.", pattern: /诺和诺德|Novo Nordisk/i },
  { id: "pfizer", name: "辉瑞", region: "overseas", kind: "pharma", displayTag: "辉瑞", en: "Pfizer", aliases: ["辉瑞", "Pfizer"], orgNames: ["辉瑞", "Pfizer"], definition: "辉瑞的药物进展和重大经营事件。", definitionEn: "Pfizer's drug progress and major corporate events.", pattern: /辉瑞|\bPfizer\b/i },
  { id: "merck", name: "默沙东", region: "overseas", kind: "pharma", displayTag: "默沙东", en: "Merck", aliases: ["默沙东", "Merck", "MSD"], orgNames: ["默沙东", "Merck & Co.", "Merck Sharp & Dohme", "MSD"], definition: "默沙东的药物进展和重大经营事件。", definitionEn: "Merck / MSD's drug progress and major corporate events.", pattern: /默沙东|\bMerck\b|\bMSD\b/i },
  { id: "jnj", name: "强生", region: "overseas", kind: "pharma", displayTag: "强生", en: "Johnson & Johnson", aliases: ["强生", "Johnson & Johnson", "J&J"], orgNames: ["强生", "Johnson & Johnson"], definition: "强生的药物进展和重大经营事件。", definitionEn: "Johnson & Johnson's drug progress and major corporate events.", pattern: /强生|Johnson\s*&\s*Johnson|\bJ&J\b/i },
  { id: "roche", name: "罗氏", region: "overseas", kind: "pharma", displayTag: "罗氏", en: "Roche", aliases: ["罗氏", "Roche", "Genentech"], orgNames: ["罗氏", "Roche", "Genentech"], definition: "罗氏的药物进展和重大经营事件。", definitionEn: "Roche's drug progress and major corporate events.", pattern: /罗氏|\bRoche\b|Genentech/i },
  { id: "novartis", name: "诺华", region: "overseas", kind: "pharma", displayTag: "诺华", en: "Novartis", aliases: ["诺华", "Novartis"], orgNames: ["诺华", "Novartis"], definition: "诺华的药物进展和重大经营事件。", definitionEn: "Novartis's drug progress and major corporate events.", pattern: /诺华|Novartis/i },
  { id: "astrazeneca", name: "阿斯利康", region: "overseas", kind: "pharma", displayTag: "阿斯利康", en: "AstraZeneca", aliases: ["阿斯利康", "AstraZeneca"], orgNames: ["阿斯利康", "AstraZeneca"], definition: "阿斯利康的药物进展和重大经营事件。", definitionEn: "AstraZeneca's drug progress and major corporate events.", pattern: /阿斯利康|AstraZeneca/i },
  { id: "sanofi", name: "赛诺菲", region: "overseas", kind: "pharma", displayTag: "赛诺菲", en: "Sanofi", aliases: ["赛诺菲", "Sanofi"], orgNames: ["赛诺菲", "Sanofi"], definition: "赛诺菲的药物进展和重大经营事件。", definitionEn: "Sanofi's drug progress and major corporate events.", pattern: /赛诺菲|Sanofi/i },
  { id: "gsk", name: "GSK", region: "overseas", kind: "pharma", displayTag: "GSK", en: "GSK", aliases: ["GSK", "GlaxoSmithKline", "葛兰素史克"], orgNames: ["GSK", "GlaxoSmithKline"], definition: "GSK 的药物进展和重大经营事件。", definitionEn: "GSK's drug progress and major corporate events.", pattern: /\bGSK\b|GlaxoSmithKline|葛兰素史克/i },
  { id: "bms", name: "百时美施贵宝", region: "overseas", kind: "pharma", displayTag: "百时美施贵宝", en: "Bristol Myers Squibb", aliases: ["百时美施贵宝", "Bristol Myers Squibb", "Bristol-Myers Squibb"], orgNames: ["百时美施贵宝", "Bristol Myers Squibb"], definition: "百时美施贵宝的药物进展和重大经营事件。", definitionEn: "Bristol Myers Squibb's drug progress and major corporate events.", pattern: /百时美施贵宝|Bristol[-\s]Myers/i },
  { id: "abbvie", name: "艾伯维", region: "overseas", kind: "pharma", displayTag: "艾伯维", en: "AbbVie", aliases: ["艾伯维", "AbbVie"], orgNames: ["艾伯维", "AbbVie"], definition: "艾伯维的药物进展和重大经营事件。", definitionEn: "AbbVie's drug progress and major corporate events.", pattern: /艾伯维|AbbVie/i },
  { id: "amgen", name: "安进", region: "overseas", kind: "pharma", displayTag: "安进", en: "Amgen", aliases: ["安进", "Amgen"], orgNames: ["安进", "Amgen"], definition: "安进的药物进展和重大经营事件。", definitionEn: "Amgen's drug progress and major corporate events.", pattern: /安进|\bAmgen\b/i },
  { id: "bayer", name: "拜耳", region: "overseas", kind: "pharma", displayTag: "拜耳", en: "Bayer", aliases: ["拜耳", "Bayer"], orgNames: ["拜耳", "Bayer"], definition: "拜耳的药物进展和重大经营事件。", definitionEn: "Bayer's drug progress and major corporate events.", pattern: /拜耳|\bBayer\b/i },
  { id: "takeda", name: "武田", region: "overseas", kind: "pharma", displayTag: "武田", en: "Takeda", aliases: ["武田", "Takeda"], orgNames: ["武田", "Takeda", "武田药品"], definition: "武田的药物进展和重大经营事件。", definitionEn: "Takeda's drug progress and major corporate events.", pattern: /武田|\bTakeda\b/i },
  { id: "isomorphic", name: "Isomorphic Labs", region: "overseas", kind: "star", displayTag: "Isomorphic", en: "Isomorphic Labs", aliases: ["Isomorphic Labs", "Isomorphic"], orgNames: ["Isomorphic Labs"], definition: "Isomorphic Labs 的 AI 药物设计。", definitionEn: "Isomorphic Labs' AI drug design.", pattern: /Isomorphic/i },
  { id: "recursion", name: "Recursion", region: "overseas", kind: "star", displayTag: "Recursion", en: "Recursion", aliases: ["Recursion", "Recursion Pharmaceuticals"], orgNames: ["Recursion Pharmaceuticals", "Recursion"], definition: "Recursion 的 AI 药物发现和重大经营事件。", definitionEn: "Recursion's AI drug discovery and major corporate events.", pattern: /\bRecursion\b/i },
  { id: "schrodinger", name: "Schrödinger", region: "overseas", kind: "star", displayTag: "Schrödinger", en: "Schrodinger", aliases: ["Schrödinger", "Schrodinger"], orgNames: ["Schrödinger", "Schrodinger"], definition: "Schrödinger 的计算药物设计和重大经营事件。", definitionEn: "Schrödinger's computational drug design and major corporate events.", pattern: /Schr[oö]dinger/i },
  { id: "xaira", name: "Xaira", region: "overseas", kind: "star", displayTag: "Xaira", en: "Xaira", aliases: ["Xaira", "Xaira Therapeutics"], orgNames: ["Xaira", "Xaira Therapeutics"], definition: "Xaira 的 AI 药物发现和重大经营事件。", definitionEn: "Xaira's AI drug discovery and major corporate events.", pattern: /\bXaira\b/i },
  { id: "generate", name: "Generate:Biomedicines", region: "overseas", kind: "star", displayTag: "Generate", en: "Generate Biomedicines", aliases: ["Generate:Biomedicines", "Generate Biomedicines"], orgNames: ["Generate:Biomedicines", "Generate Biomedicines"], definition: "Generate:Biomedicines 的蛋白生成和重大经营事件。", definitionEn: "Generate:Biomedicines' protein generation and major corporate events.", pattern: /Generate[:\s]Biomedicines/i },
  { id: "chai", name: "Chai Discovery", region: "overseas", kind: "star", displayTag: "Chai", en: "Chai Discovery", aliases: ["Chai Discovery"], orgNames: ["Chai Discovery"], definition: "Chai Discovery 的分子模型和重大经营事件。", definitionEn: "Chai Discovery's molecular models and major corporate events.", pattern: /Chai Discovery/i },
  { id: "evolutionaryscale", name: "EvolutionaryScale", region: "overseas", kind: "star", displayTag: "EvolutionaryScale", en: "EvolutionaryScale", aliases: ["EvolutionaryScale", "Evolutionary Scale"], orgNames: ["EvolutionaryScale"], definition: "EvolutionaryScale 的生物模型和重大经营事件。", definitionEn: "EvolutionaryScale's biological models and major corporate events.", pattern: /Evolutionary\s?Scale/i },
  { id: "absci", name: "Absci", region: "overseas", kind: "star", displayTag: "Absci", en: "Absci", aliases: ["Absci"], orgNames: ["Absci"], definition: "Absci 的 AI 抗体设计和重大经营事件。", definitionEn: "Absci's AI antibody design and major corporate events.", pattern: /\bAbsci\b/i },
  { id: "iambic", name: "Iambic", region: "overseas", kind: "star", displayTag: "Iambic", en: "Iambic", aliases: ["Iambic", "Iambic Therapeutics"], orgNames: ["Iambic", "Iambic Therapeutics"], definition: "Iambic 的 AI 药物发现和重大经营事件。", definitionEn: "Iambic's AI drug discovery and major corporate events.", pattern: /\bIambic\b/i },
  { id: "insitro", name: "insitro", region: "overseas", kind: "star", displayTag: "insitro", en: "insitro", aliases: ["insitro"], orgNames: ["insitro"], definition: "insitro 的机器学习药物发现和重大经营事件。", definitionEn: "insitro's machine-learning drug discovery and major corporate events.", pattern: /\binsitro\b/i },
  { id: "lila", name: "Lila Sciences", region: "overseas", kind: "star", displayTag: "Lila", en: "Lila Sciences", aliases: ["Lila Sciences"], orgNames: ["Lila Sciences"], definition: "Lila Sciences 的自动化科学实验和重大经营事件。", definitionEn: "Lila Sciences' automated science and major corporate events.", pattern: /Lila Sciences/i },
];

export const COMPANY_IDS = new Set(COMPANIES.map((c) => c.id));

/** 预筛和评分提示词里点名的公司。名单外的纯商业新闻仍然拦。 */
export function companyPromptList(): string {
  return COMPANIES.map((c) => c.name).join("、");
}
