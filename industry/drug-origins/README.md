# 药物来历和查证过的解读

每个文件是一家公司，文件名是公司 id。里面的键是药物键：药名转小写，只留字母和数字（`SHR-A1904` 写成 `shra1904`）。档案页直接读这些文件，没有的字段不显示。有 `brief` 的药不再让模型写解读；有 `approved` 的药不再列入在研。不是药的条目（受试者分组、辅料、对照药）或和别的条目重复的，只写 `name` 和 `skip`（原因），也不列入。

```json
{
  "insilico": {
    "ins018055": {
      "name": "Rentosertib",
      "aliases": ["INS018_055"],
      "kind": "自研",
      "from": "引进的才写：哪家公司、研究所或大学，哪个项目，哪年，首付多少",
      "history": [{ "date": "2021-02", "text": "提名为临床前候选药", "url": "https://…" }],
      "approved": { "date": "2025-06", "where": "中国", "url": "https://…" },
      "patent": { "id": "WO2022179528A1", "url": "https://…", "applicant": "英矽智能", "date": "2021-02" },
      "inventors": ["专利上的发明人"],
      "scientists": [{ "name": "关键科学家", "citations": 24788, "hIndex": 75 }],
      "basis": "站在谁的工作上：哪个结构、哪篇论文、哪个先行药",
      "sources": ["解读里用到、上面没列出的来源网址"],
      "brief": {
        "intro": "", "problem": "", "problemNote": "", "what": "", "design": [], "innovation": "", "summary": "", "indication": ""
      }
    }
  }
}
```

`kind` 只能是：自研、引进、收购得来、合作开发。`brief` 各字段怎么写，看 `.grok/skills/ai4s-dossier/dist/write-lite.md`，`indication` 是中文病名。每一条都要打开来源核对过。写完运行 `node .grok/skills/ai4s-dossier/scripts/check-origins.mjs 文件`，它会列出找不到出处的数字。
