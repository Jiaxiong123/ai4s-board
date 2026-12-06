// 打开来历文件里的每条来源，列出解读中找不到出处的数字。
// 用法：node .grok/skills/ai4s-dossier/scripts/check-origins.mjs industry/drug-origins/hengrui.json [药物键…]
import { readFileSync } from "node:fs";

const [file, ...only] = process.argv.slice(2);
const cache = new Map();

async function page(url, tries = 3) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
    return res.ok ? await res.text() : "";
  } catch (error) {
    if (tries > 1) return page(url, tries - 1);
    throw error;
  }
}

/** 论文读摘要，开放获取的再读全文；试验读登记；其余读网页文字。 */
function read(url) {
  if (!cache.has(url)) cache.set(url, (async () => {
    try {
      const pmid = /pubmed\.ncbi\.nlm\.nih\.gov\/(\d+)/.exec(url)?.[1];
      const doi = /doi\.org\/(10\..+)$/.exec(url)?.[1];
      const nct = /(NCT\d{8})/.exec(url)?.[1];
      if (nct) return await page(`https://clinicaltrials.gov/api/v2/studies/${nct}`);
      if (!pmid && !doi) return await page(url);
      const query = pmid ? `EXT_ID:${pmid} AND SRC:MED` : `DOI:"${decodeURIComponent(doi)}"`;
      const body = JSON.parse(await page(`https://www.ebi.ac.uk/europepmc/webservices/rest/search?${new URLSearchParams({ query, resultType: "core", format: "json" })}`));
      const row = body.resultList?.result?.[0] ?? {};
      const full = row.isOpenAccess === "Y" && row.pmcid ? await page(`https://www.ebi.ac.uk/europepmc/webservices/rest/${row.pmcid}/fullTextXML`) : "";
      // 会议摘要 Europe PMC 多半没有，Crossref 有。
      const other = doi && !row.abstractText ? JSON.parse(await page(`https://api.crossref.org/works/${doi}`) || "{}").message?.abstract ?? "" : "";
      return `${row.title ?? ""} ${row.abstractText ?? ""} ${full} ${other}`;
    } catch {
      return "";
    }
  })());
  return cache.get(url);
}

const tidy = (text) => text.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(+code)).replace(/(\d)[·٫](\d)/g, "$1.$2").replace(/(\d),(?=\d{3})/g, "$1");

/** 期别、日期、基因名和代号里的数字不用核对。 */
const numbers = (text) => [...new Set(text
  .replace(/\d{4} ?年(?: ?\d+ ?月)?(?: ?\d+ ?日)?|\d[ab]?(?:\/\d)? ?期|[A-Za-z][A-Za-z0-9-]*\d[A-Za-z0-9-]*|\d+ ?型/g, " ")
  .replace(/(\d),(?=\d{3})/g, "$1")
  .match(/\d+(?:\.\d+)?/g) ?? [])].filter((value) => value.includes(".") || +value > 10);

let bad = 0;
for (const drugs of Object.values(JSON.parse(readFileSync(file, "utf8")))) {
  for (const [key, drug] of Object.entries(drugs)) {
    if (!drug.brief || (only.length && !only.includes(key))) continue;
    const text = JSON.stringify(drug.brief);
    const urls = new Set([...(drug.history ?? []).map((item) => item.url), ...(drug.sources ?? []), drug.patent?.url, ...[...text.matchAll(/NCT\d{8}/g)].map((match) => `https://clinicaltrials.gov/study/${match[0]}`)].filter(Boolean));
    const pages = [];
    for (const url of urls) pages.push([url, tidy(await read(url))]);
    const all = pages.map(([, body]) => body).join(" ");
    const found = (value) => new RegExp(`(?:^|[^\\d.])${value.replace(".", "\\.")}0*(?:[^\\d.]|\\.(?!\\d)|$)`).test(all);
    // 英文来源写 1.35 billion 或 75 million，中文写 13.5 亿、7500 万。
    const scaled = (value) => [...text.matchAll(/(\d+(?:\.\d+)?) ?([亿万])/g)].some((match) => match[1] === value
      && (match[2] === "亿" ? [value / 10, value * 100] : [value / 100, value * 10]).some((item) => found(String(+item.toPrecision(8)))));
    const missing = numbers(text).filter((value) => !found(value) && !scaled(value));
    const closed = pages.filter(([, body]) => body.length < 400).map(([url]) => url);
    if (missing.length || closed.length) console.log(`${key}\n${missing.length ? `  找不到出处的数字：${missing.join("、")}\n` : ""}${closed.map((url) => `  打不开：${url}\n`).join("")}`);
    bad += missing.length;
  }
}
console.log(bad ? `共 ${bad} 个数字找不到出处。补上来源网址（写进 sources），或改掉、删掉。` : "每个数字都有出处。");
process.exit(bad ? 1 : 0);
