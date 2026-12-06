// 这个行业的分类体系：类别、标签词表、机构名录，以及防止张冠李戴的身份词典。
// 模型按这里的词表打标签，主题页（topics.json）按标签归类，筛选栏按类别分组。
// 类别的 key 会出现在网址里（/all?category=…），上线后就不要再改。
import { COMPANIES } from "./companies.ts";

/**
 * 网页上的类别。key 是网址和接口里的身份。section 是日报分节标题。
 * guide 告诉结构抽取模型这一类收什么。心血管不是类别，是标签「心血管」，主题页按它筛选。
 */
export const CATEGORIES = [
  { key: "drug-ai", tagColor: "turquoise", label: "AI 制药", feedLabel: "AI 制药", section: "AI 制药", guide: "AI 用于发现、设计、筛选、优化候选药物，或用于药物相关的临床试验设计与结果。重心是药，不是蛋白方法本身。没有新方法的获批、临床结果、授权、并购和融资，归企业动态，不归这里。" },
  { key: "protein", tagColor: "indigo", label: "蛋白与分子设计", feedLabel: "蛋白与分子设计", section: "蛋白与分子设计", guide: "蛋白结构、蛋白语言模型、分子生成、对接、酶与抗体设计。服务药物管线但讲的是分子方法时归这里；已经进入药物项目进展、没有新方法的归 AI 制药。" },
  { key: "genome", tagColor: "green", label: "基因组与细胞", feedLabel: "基因组与细胞", section: "基因组与细胞", guide: "基因组、转录组、单细胞、基因调控、细胞状态与细胞图谱上的 AI。单个临床诊断模型归医学与临床 AI。只讲蛋白结构、不讲细胞或基因组的归蛋白与分子设计。" },
  { key: "clinical", tagColor: "orange", label: "医学与临床 AI", feedLabel: "医学与临床 AI", section: "医学与临床 AI", guide: "影像、病历、诊断、预后、临床试验和临床决策里的 AI。涉及心血管、冠脉或心脏时，类别仍按科学问题归，并另加标签「心血管」。没有使用 AI 的临床研究不归这里。" },
  { key: "materials", tagColor: "violet", label: "材料与化学", feedLabel: "材料与化学", section: "材料与化学", guide: "材料、催化、化学反应和分子模拟上的 AI。生物大分子（蛋白、抗体、酶）归蛋白与分子设计，不因出现“分子”二字归这里。" },
  { key: "lab-auto", tagColor: "purple", label: "科研智能体", feedLabel: "科研智能体与自动化实验室", section: "科研智能体与自动化实验室", guide: "面向科研的智能体、自动实验、自我驱动实验室、实验机器人和从文献到实验的闭环。聊天、办公、编程助手，以及没有实验或科学任务的通用智能体，不归这里。" },
  { key: "company-news", tagColor: "blue", label: "企业动态", feedLabel: "企业动态", section: "企业动态", guide: "只收名录里的药企和 AI 制药公司（subjects 用它们的 id，名单在机构名录，不猜测地域）。收两类：与 AI 有关的实质进展（新模型、新平台、管线中的 AI 设计或实验）；重大事件：新药获批或被拒、关键临床结果、重要的授权合作、并购、大额融资。不收例行财报、人事变动、公益、会议预告、股票涨跌评论、营销稿。方法论文和实验验证即使点名这些公司，也按科学问题归到前面的类别。名单外公司的商业新闻不归这里。" },
] as const satisfies ReadonlyArray<{ key: string; tagColor: string; label: string; feedLabel?: string; section: string; guide: string; commentary?: true }>;

/**
 * 报头上的一类发布计数。新方法分散在各类里，没有单独一类“发布”，所以不计数。
 */
export const RELEASE: { category: string; tag: string; unit: string } | null = null;

/** 周报月报总述可以直接写的行业通用词（小写）。站名会自动算进去。 */
export const PLAIN_TERMS: readonly string[] = ["ai", "ai4s", "api", "dna", "gpu", "llm", "rna"];

/** 内容类型。评分按类型给五个维度不同的权重，类型名保持框架原有的七个。 */
export const ITEM_TYPES = ["model_release", "product_launch", "tool_or_prompt", "research_paper", "industry_event", "opinion_analysis", "tutorial_explainer"] as const;

/** 每篇资料的第一个标签必须是这些分类标签之一。 */
export const CATEGORY_TAGS = [
  "新方法", "实验验证", "开源/仓库", "工具/资源", "教程/实践", "观点", "评测/基准", "行业动态", "政策/监管", "其他",
] as const;

/** 可选的主题标签。心血管用来筛选，不是类别。 */
export const TOPIC_TAGS = [
  "心血管", "蛋白", "药物", "基因组", "单细胞", "细胞", "临床", "影像", "材料", "化学", "自动化实验", "科研智能体", "基础模型",
] as const;

/** 可选的实体标签。 */
export const ENTITY_TAGS = ["DeepMind", "Google", "Isomorphic", "Arc", "NVIDIA", "OpenAI", "Anthropic", "Hugging Face", "Recursion", "Insilico"] as const;

/** 模型常写的近义词，统一成词表里的写法。 */
export const TAG_SYNONYMS: Readonly<Record<string, string>> = {
  论文: "新方法", 研究: "新方法", paper: "新方法", papers: "新方法", "论文/研究": "新方法", 方法: "新方法", 模型: "新方法", 模型发布: "新方法",
  实验: "实验验证", 验证: "实验验证", 临床试验: "实验验证",
  "open-source": "开源/仓库", 开源: "开源/仓库", 仓库: "开源/仓库", repo: "开源/仓库", 代码: "开源/仓库", 数据: "开源/仓库",
  工具: "工具/资源", 数据库: "工具/资源", 资源: "工具/资源", 产品: "工具/资源", 产品更新: "工具/资源",
  教程: "教程/实践", 指南: "教程/实践", 实践: "教程/实践", "教程/实践": "教程/实践",
  观点: "观点", 评论: "观点", 大佬观点: "观点",
  评测: "评测/基准", 基准: "评测/基准", benchmark: "评测/基准",
  行业: "行业动态", 动态: "行业动态", 融资: "行业动态", 合作: "行业动态",
  政策: "政策/监管", 监管: "政策/监管",
  心脏: "心血管", 冠脉: "心血管", 心血管病: "心血管",
  蛋白质: "蛋白", 分子: "蛋白", 药物发现: "药物", 制药: "药物",
  基因: "基因组", 单细胞组: "单细胞",
  医学: "临床", 诊断: "临床",
  催化: "化学", 催化剂: "化学",
  智能体: "科研智能体", agent: "科研智能体", 自动化实验室: "自动化实验",
};

/** 网页上的标签名。null 表示不对读者展示。 */
export const TAG_DISPLAY: Readonly<Record<string, string | null>> = {
  "开源/仓库": "开源",
  "工具/资源": "工具",
  "教程/实践": "教程",
  "评测/基准": "评测",
  "政策/监管": "政策",
};

const LABS: Record<string, { name: string; displayTag: string | null; aliases: string[]; orgNames?: string[]; otherNames?: string[] }> = {
  google: { name: "Google", displayTag: "Google", aliases: ["Google", "DeepMind", "谷歌"], orgNames: ["Google DeepMind", "Google Research", "Google", "DeepMind", "谷歌"], otherNames: ["Google AI"] },
  nvidia: { name: "NVIDIA", displayTag: "NVIDIA", aliases: ["NVIDIA", "英伟达"], orgNames: ["NVIDIA", "英伟达"] },
  openai: { name: "OpenAI", displayTag: "OpenAI", aliases: ["OpenAI"], orgNames: ["OpenAI"] },
  anthropic: { name: "Anthropic", displayTag: "Anthropic", aliases: ["Anthropic", "Claude"], orgNames: ["Anthropic"] },
  "hugging-face": { name: "Hugging Face", displayTag: "Hugging Face", aliases: ["Hugging Face"], orgNames: ["Hugging Face", "HuggingFace"] },
  arc: { name: "Arc Institute", displayTag: "Arc", aliases: ["Arc Institute", "Arc"], orgNames: ["Arc Institute"] },
};

/** 实验室加上 companies.ts 里的药企。同名 id（英矽智能、Isomorphic、Recursion）以名单为准。 */
export const ENTITIES: Record<string, { name: string; displayTag: string | null; aliases: string[]; orgNames?: string[]; otherNames?: string[] }> = {
  ...LABS,
  ...Object.fromEntries(COMPANIES.map((c) => [c.id, { name: c.name, displayTag: c.displayTag, aliases: [...c.aliases], orgNames: [...c.orgNames] }])),
};

/** 标题和摘要里出现的机构，必须在原文里也出现过。 */
export const IDENTITY_LEXICON: ReadonlyArray<{ id: string; name: string; patterns: RegExp[] }> = [
  { id: "google", name: "Google / DeepMind", patterns: [/google|deepmind|谷歌|\bAlphaFold\b|\bAlphaGenome\b/i] },
  { id: "nvidia", name: "NVIDIA", patterns: [/nvidia|英伟达|\bcuda\b|\bbionemo\b/i] },
  { id: "openai", name: "OpenAI", patterns: [/openai/i] },
  { id: "anthropic", name: "Anthropic", patterns: [/anthropic|\bclaude\b/i] },
  { id: "hugging-face", name: "Hugging Face", patterns: [/hugging\s?face/i] },
  { id: "arc", name: "Arc Institute", patterns: [/arc institute|\barcinstitute\b/i] },
  ...COMPANIES.map((c) => ({ id: c.id, name: c.name, patterns: [c.pattern] })),
];

/** 这些域名上的文章，发布方就是对应的机构。 */
export const PUBLISHER_DOMAINS: ReadonlyArray<{ entityId: string; domains: readonly string[] }> = [
  { entityId: "google", domains: ["deepmind.google", "research.google"] },
  { entityId: "nvidia", domains: ["nvidia.com", "developer.nvidia.com", "blogs.nvidia.com"] },
  { entityId: "openai", domains: ["openai.com"] },
  { entityId: "anthropic", domains: ["anthropic.com"] },
  { entityId: "hugging-face", domains: ["huggingface.co"] },
  { entityId: "isomorphic", domains: ["isomorphiclabs.com"] },
  { entityId: "arc", domains: ["arcinstitute.org"] },
];

export const IDENTITY_CONTEXT_ALIASES: ReadonlyArray<{ entityId: string; pattern: RegExp }> = [
  { entityId: "google", pattern: /\bGoogle DeepMind\b/i },
];
