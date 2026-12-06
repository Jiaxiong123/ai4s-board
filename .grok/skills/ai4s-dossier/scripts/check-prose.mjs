// 检查药物中文有没有踩到硬禁令。用法：node scripts/check-prose.mjs < 文稿
import { readFileSync } from "node:fs";

const text = readFileSync(0, "utf8");
const bans = [
  [/不是[^。]{0,40}而是/, "翻案腔：不是……而是……"],
  [/不在于[^。]{0,40}而在于/, "翻案腔：不在于……而在于……"],
  [/你以为[^。]{0,40}其实/, "翻案腔：你以为……其实……"],
  [/表面上[^。]{0,20}实际/, "翻案腔：表面上……实际上……"],
  [/与其说[^。]{0,40}不如说/, "翻案腔：与其说……不如说……"],
  [/暂无|待补充|值得注意的是|综上所述|在当今/, "空话或套话"],
  [/赋能|抓手|闭环|底层逻辑/, "黑话"],
  [/https?:\/\//, "网址"],
  [/[—–]|——/, "破折号"],
];
const hits = [];
for (const [pattern, reason] of bans) {
  if (pattern.test(text)) hits.push(reason);
}
for (const part of text.split(/[。！？\n]/)) {
  const cjk = (part.match(/[\u4e00-\u9fff]/g) ?? []).length;
  const latin = (part.match(/[A-Za-z]/g) ?? []).length;
  if (latin > 40 && latin > cjk * 2) hits.push(`英文句子：${part.trim().slice(0, 48)}`);
}
if (hits.length) {
  console.error(hits.join("\n"));
  process.exit(1);
}
