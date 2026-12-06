/** 在研药物：只认牵头申办方，按药物合并。页面先显示最高期别、最近更新的 15 个。 */

const RULES: Record<string, { allow: RegExp[]; deny: RegExp[] }> = {
  insilico: { allow: [/insilico medicine/i], deny: [] },
  recursion: { allow: [/^recursion pharmaceuticals\b/i, /exscientia/i], deny: [] },
  lilly: { allow: [/^eli lilly\b/i, /^loxo oncology\b/i], deny: [] },
  hengrui: { allow: [/hengrui/i, /恒瑞/], deny: [] },
  akeso: { allow: [/akesobio/i, /^akeso\b/i], deny: [] },
  cspc: { allow: [/^cspc\b/i, /conjupro/i], deny: [] },
  "sino-biopharm": { allow: [/chia tai tianqing/i, /^invox pharma/i], deny: [] },
  "fosun-pharma": { allow: [/fosun/i, /henlius/i], deny: [] },
  metis: { allow: [/^metis pharmaceuticals/i], deny: [] },
  merck: { allow: [/merck sharp/i, /merck\s*&\s*co/i, /\bmsd\b/i], deny: [/merck kgaa/i, /merck serono/i, /emd serono/i] },
  roche: { allow: [/genentech/i, /\broche\b/i, /hoffmann-la roche/i], deny: [] },
  jnj: { allow: [/johnson\s*&\s*johnson/i, /\bjanssen\b/i], deny: [] },
};

const QUERY: Record<string, string> = {
  insilico: "InSilico Medicine",
  recursion: "Recursion",
  lilly: "Eli Lilly",
  hengrui: "Hengrui",
  akeso: "Akeso",
  cspc: "CSPC",
  "sino-biopharm": "Chia Tai Tianqing",
  hansoh: "Hansoh",
  "fosun-pharma": "Fosun",
  junshi: "Junshi",
  metis: "METiS Pharmaceuticals",
  generate: "Generate Biomedicines",
  merck: "Merck Sharp",
  roche: "Roche",
  jnj: "Johnson & Johnson",
};

export const EXTRA_QUERIES: Record<string, string[]> = {
  beigene: ["BeOne"],
  "sino-biopharm": ["invoX"],
  "fosun-pharma": ["Henlius"],
  recursion: ["Exscientia"],
  lilly: ["Loxo Oncology"],
  cspc: ["Conjupro"],
  merck: ["MSD"],
  roche: ["Genentech"],
  jnj: ["Janssen"],
};

export function sponsorQuery(id: string, fallback: string): string {
  return QUERY[id] ?? fallback;
}

/** 名字对上才算这家公司牵头。默沙东不认 Merck KGaA；没写专门规则的，只用不少于 4 个字的叫法。 */
export function leadMatches(companyId: string, sponsor: string, phrases: readonly string[]): boolean {
  const name = sponsor.trim();
  if (!name) return false;
  const rule = RULES[companyId];
  if (rule) {
    if (rule.deny.some((re) => re.test(name))) return false;
    return rule.allow.some((re) => re.test(name));
  }
  return phrases.some((phrase) => {
    const text = phrase.trim();
    if (text.length < 4) return false;
    return new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i").test(name);
  });
}

export const PHASE_NUMBER: Record<string, number> = { EARLY_PHASE1: 1, PHASE1: 1, PHASE2: 2, PHASE3: 3, PHASE4: 4 };
const SKIP_DRUG = /placebo|安慰剂|\bsaline\b|\bvehicle\b|^soc$|standard of care|标准治疗|\brifampicin\b|\brifampin\b|\bitraconazole\b|\bfluconazole\b|\bmidazolam\b|\bomeprazole\b|\bketoconazole\b|\bshingrix\b|choice of|^fixed\b|^(?:chemotherapy|sham|mmc|bcg|thp|tcbhp)$|androgen deprivation|methotrexate|\babdomen\b|background therapy/i;

/** 化疗底子药，以及「A, B」「A + B」「A combined with B」这种把整个方案写成一个名字的。 */
const BACKBONE = /paclitaxel|docetaxel|etoposide|platin(?:um)?\b|gemcitabine|pemetrexed|capecitabine|fluorouracil|^[^(]*(?:[,+＋、；;/]|\b(?:combin|plus|with|after|before)\b)/i;

export function phaseOf(phases: readonly string[]): number {
  return phases.reduce((best, phase) => Math.max(best, PHASE_NUMBER[phase] ?? 0), 0);
}

/** 名字里不属于药名的部分：放射标记、剂量、给药方式、剂型和盐。 */
const DOSE_FORM = /^(?:biological|drug):\s*|^.*\bgroup\b.*:\s*|^the\s+|^[[(]?(?:14|¹⁴)C[\])]?[-\s]*|\b(?:administered|dos(?:e|ing))\b.*$|\bin$|\b\d+(?:\.\d+)?\s*m[gl](?:\/ml)?\b|\bs\.c\.|\b(?:sc|iv|sad|mad|for|dry|sr|er|xr|flexible|q\d+w|infusions?|monotherapy|blinded|intravenous|subcutaneous|inhalation|long-acting|sustained-release|pens?|(?:eye |nasal )?(?:drops|sprays?)|ointments?|creams?|patch|base gel|gel|pre-?filled (?:pens?|syringes?)|powder\s+for\s+oral\s+suspensions?|granules?\s+in\s+capsules?|tablets?|tabella|capsules?|[il]njections?|oral|granules?|solutions?|suspensions?|powders?|sodium|hydrochloride|phosphate|fumarate|mesylate|maleate|tosylate|isethionate|olamine|erbumine)\b/gi;

/** 括号里和药名后面跟着的代号，是同一个药的别名：Sefaxersen (RO7434656)、Itepekimab SAR440340。 */
const WITH_CODE = /^([A-Za-z]{6,}(?: [a-z]{5,})?) ([A-Z]{2,}[- ]?\d{3,}[A-Z]?)$/;

export function displayName(raw: string): string {
  const name = raw.replace(/[（(][^)）]*[)）]/g, " ").replace(DOSE_FORM, "").replace(/\s+/g, " ").replace(/^[\s.,;-]+|[\s.,;-]+$/g, "");
  return WITH_CODE.exec(name)?.[1] ?? (name || raw);
}

export function otherNames(raw: string): string[] {
  const inside = [...raw.matchAll(/[（(]([^)）]*)[)）]/g)].flatMap((match) => match[1]!.split(/[,，;]/)).map((item) => item.trim());
  const code = WITH_CODE.exec(raw.replace(/[（(][^)）]*[)）]/g, " ").replace(DOSE_FORM, "").replace(/\s+/g, " ").trim())?.[2];
  // 普通词（Reference、blinded）不是别名，代号都带数字。
  return [...inside, code ?? ""].filter((item) => /^[A-Z][A-Za-z0-9-]*\d[A-Za-z0-9-]*$|^[A-Z]{2,} \d{3,}$/.test(item) && !/^RP2D$/i.test(item));
}

export function drugKey(name: string): string {
  return displayName(name).toLowerCase().replace(/[^a-z0-9一-鿿]+/g, "");
}

export interface Trial {
  nctId: string;
  title: string;
  lead: string;
  phases: string[];
  interventions: Array<{ type: string; name: string }>;
  conditions: string[];
  updated: string;
}

/**
 * 试验研究的是哪个药：名字最先出现在标题里的那个。顺铂、帕博利珠单抗这类对照和联合用药不算这家公司的在研药物。
 * 标题里一个都没提到时，只有一个药才认得出来。
 */
export function studiedNames(trial: Trial): string[] {
  const names = trial.interventions
    .map((item) => ({ ...item, name: item.name.replace(/\s+(?:or|and)\s+(?:matching\s+)?placebo\b.*$/i, "") }))
    .filter((item) => (item.type === "DRUG" || item.type === "BIOLOGICAL") && !SKIP_DRUG.test(item.name.trim()) && !BACKBONE.test(item.name) && drugKey(item.name))
    .map((item) => item.name);
  const title = trial.title.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]+/g, "");
  const places = names.map((name) => title.indexOf(drugKey(name)));
  const first = Math.min(...places.filter((at) => at >= 0));
  if (Number.isFinite(first)) return names.filter((_, i) => places[i] === first);
  return new Set(names.map(drugKey)).size === 1 ? names : [];
}

/** 公司页先展开这么多个，其余仍在名单里，页面上可以展开。 */
export const LIST_LIMIT = 15;
