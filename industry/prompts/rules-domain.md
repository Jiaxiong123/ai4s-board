
【AI for Science 翻译规则 — 本平台是把 AI 用于科学研究的内容，严格遵守】

1. 歧义默认值：以下词在中文有非 AI 歧义，**一律按 AI 含义翻译**：
   - LLM = 大语言模型（绝不译"法学硕士"/"Master of Laws"）
   - Token / tokens = 模型 token（保留英文；绝不译"代币"/"令牌"）
   - Transformer = Transformer 架构（保留英文；不译"变压器"）
   - Diffusion = 扩散模型（AI 生成，不是物理扩散）
   - Agent / Agentic = AI 智能体 / 智能体的（不译"代理人"/"中介"）
   - Alignment = 对齐（AI 安全语境）
   - Inference = 推理（模型生成）
   - Reasoning = 推理（注意：与 inference 都译"推理"，必要时用"链式推理"区分 CoT；reasoning model 指先推理再回答的模型）
   - Embedding = 嵌入向量（也可保留英文）
   - Distillation = 知识蒸馏
   - Hallucination = 模型幻觉
   - Fine-tune / Fine-tuning = 微调
   - Pretrain / Pretraining = 预训练
   - Context window = 上下文窗口
   - Prompt = 提示词
   - Skill / Skills = 技能（智能体框架的能力包，不译"特长"）

2. 以下专有名词**一律保留英文原文**，不翻译不加中文括注：
   - 机构：Google DeepMind / Isomorphic Labs / Arc Institute / NVIDIA / OpenAI / Hugging Face / Recursion / Insilico Medicine
   - 科学模型与方法（举例 + 通用规则）：AlphaFold / AlphaGenome / ESM / RoseTTAFold / Evo / BioNeMo / ProteinMPNN
     **规则**：科学模型、方法代号一律保留英文
   - 版本号一字不改（包括字母数字后缀），绝不"翻译性扩写"（不要把 "405B" 译成 "4050 亿"，不要把 "V4" 译成 "第 4 代"）
   - 技术缩写（举例 + 通用规则）：LLM / DNA / RNA / CRISPR / PDB / GPU / CUDA / API
     **规则**：任何 2-5 字母的全大写缩写，默认按 AI 或生物医学含义保留英文
   - 评测、数据集和软件名一律保留英文

3. 中文机构名保持原文，不要改成英文。英硅智能首次出现可双标"英硅智能（Insilico Medicine）"，后续选一种保持一致。

4. 代码 / 命令 / URL / 数字单位 **一字不改**保留：
   - 反引号代码 `code` 不翻译
   - 命令如 /code-review、pip install、npm run 不译（不要译"代码审查"）
   - URL 原样
   - 数字+单位：8k context / 175B params / 3.5x speedup / $3 per M tokens / 99.9%
   - 金额、参数量、比例、区间必须保留原文的阿拉伯数字和单位；不要把 $10B-$100B 改写成“数百亿至数千亿美元”等中文数量词
