// 英文版用的行业词。本站不做英文版（site/site.ts 的 ENGLISH 为 null），这里仍补全，测试会核对。
import { COMPANIES } from "./companies.ts";
import type { CATEGORIES } from "./taxonomy.ts";

type CategoryKey = (typeof CATEGORIES)[number]["key"];

export const CATEGORY_EN: Record<CategoryKey, { label: string; feedLabel: string; section: string }> = {
  "drug-ai": { label: "AI drug discovery", feedLabel: "AI drug discovery", section: "AI drug discovery" },
  protein: { label: "Proteins & molecules", feedLabel: "Proteins & molecules", section: "Proteins & molecules" },
  genome: { label: "Genomes & cells", feedLabel: "Genomes & cells", section: "Genomes & cells" },
  clinical: { label: "Clinical AI", feedLabel: "Clinical AI", section: "Clinical AI" },
  materials: { label: "Materials & chemistry", feedLabel: "Materials & chemistry", section: "Materials & chemistry" },
  "lab-auto": { label: "Lab agents", feedLabel: "Lab agents & automation", section: "Lab agents & automation" },
  "company-news": { label: "Company news", feedLabel: "Company news", section: "Company news" },
};

export const TAG_EN: Record<string, string> = {
  新方法: "New methods", "实验验证": "Experimental validation", "开源/仓库": "Open resources", 开源: "Open resources",
  "工具/资源": "Tools", 工具: "Tools", "教程/实践": "Tutorials", 教程: "Tutorials", 观点: "Opinion",
  "评测/基准": "Benchmarks", 评测: "Benchmarks", 行业动态: "Field news", "政策/监管": "Policy", 政策: "Policy", 其他: "Other",
  心血管: "Cardiovascular", 蛋白: "Proteins", 药物: "Drugs", 基因组: "Genomics", 单细胞: "Single cell", 细胞: "Cells",
  临床: "Clinical", 影像: "Imaging", 材料: "Materials", 化学: "Chemistry", 自动化实验: "Self-driving labs",
  科研智能体: "Science agents", 基础模型: "Foundation models",
};

export const TOPIC_EN: Record<string, { name: string; definition: string }> = {
  "china-companies": { name: "Chinese companies", definition: "Pharma and AI drug-discovery companies on the China list. The list decides the group." },
  "overseas-companies": { name: "Overseas companies", definition: "Pharma and AI drug-discovery companies on the overseas list. The list decides the group." },
  ...Object.fromEntries(COMPANIES.map((c) => [c.id, { name: c.en, definition: c.definitionEn }])),
  google: { name: "Google DeepMind", definition: "DeepMind and Google Research on scientific AI." },
  nvidia: { name: "NVIDIA", definition: "NVIDIA's models and tools for biology, chemistry and lab computing." },
  openai: { name: "OpenAI", definition: "OpenAI work that is used for scientific research." },
  anthropic: { name: "Anthropic", definition: "Anthropic's Claude models and their use in scientific research." },
  "hugging-face": { name: "Hugging Face", definition: "Open scientific models, datasets and tools on Hugging Face." },
  arc: { name: "Arc Institute", definition: "Arc Institute's models and biological findings." },
  "drug-discovery": { name: "AI drug discovery", definition: "AI used to find, design or test drug candidates." },
  "protein-design": { name: "Protein & molecule design", definition: "Protein structure, protein language models and molecule design." },
  genome: { name: "Genomes & cells", definition: "AI for genomes, single cells and cell state." },
  clinical: { name: "Clinical AI", definition: "AI for imaging, records, diagnosis and trials." },
  materials: { name: "Materials & chemistry", definition: "AI for materials, catalysis and chemistry." },
  "lab-agents": { name: "Lab agents", definition: "Science agents and self-driving laboratories." },
  cardiovascular: { name: "Cardiovascular", definition: "AI applied to the heart, coronary disease and cardiovascular medicine." },
  "new-methods": { name: "New methods", definition: "New scientific methods that use AI." },
  validation: { name: "Experimental validation", definition: "Work with a wet-lab, clinical or prospective test." },
  "open-resources": { name: "Open resources", definition: "Open code, weights, data and protocols." },
};

export const TOPIC_GROUP_EN: Record<string, { name: string; blurb: string }> = {
  company: { name: "Companies and labs", blurb: "Chinese companies, overseas companies, then research labs" },
  field: { name: "Fields", blurb: "Drug discovery, proteins, genomes, medicine, materials, lab automation" },
  genre: { name: "What kind", blurb: "New methods, validation, and open resources" },
};

export const RELEASE_UNIT_EN = { one: "new method", many: "new methods" };
