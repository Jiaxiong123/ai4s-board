// 试验登记的结构化内容、档案页和数字核对。只处理已经拿到的数据，不访问网络。
import type { Catalyst } from "./catalyst.ts";
import { displayName, drugKey, otherNames, PHASE_NUMBER, phaseOf, studiedNames, type Trial } from "./drugs.ts";

const ACTIVE = new Set(["RECRUITING", "ACTIVE_NOT_RECRUITING", "ENROLLING_BY_INVITATION"]);

export const STATUS_ZH: Record<string, string> = {
  RECRUITING: "招募中",
  NOT_YET_RECRUITING: "尚未招募",
  ACTIVE_NOT_RECRUITING: "进行中，不再招募",
  ENROLLING_BY_INVITATION: "邀请入组",
  COMPLETED: "已完成",
  TERMINATED: "已终止",
  WITHDRAWN: "已撤回",
  SUSPENDED: "暂停",
  UNKNOWN: "状态未知",
};

export function statusLabel(status: string): string {
  return STATUS_ZH[status] ?? (status || "状态未知");
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function text(value: unknown): string {
  return typeof value === "string" ? value.replace(/\\_/g, "_").replace(/\\>/g, ">").replace(/\\</g, "<").trim() : "";
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

export function monthOf(date: string | null | undefined): string | null {
  const match = /^(\d{4})(?:-(\d{2}))?/.exec(date ?? "");
  if (!match) return null;
  return match[2] ? `${match[1]}-${match[2]}` : match[1];
}

/** 日历上的两年前。试验日期没有时区，不经过本地时区换算。 */
function twoYearsBefore(day: string): string {
  return `${Number(day.slice(0, 4)) - 2}${day.slice(4)}`;
}

export function fdaName(name: string): string | null {
  const cleaned = displayName(name).toUpperCase().replace(/[^A-Z0-9 _-]/g, " ").replace(/\s+/g, " ").trim();
  if (!/[A-Z]{3,}/.test(cleaned)) return null;
  return cleaned;
}

/** openFDA 已批准的成分名或商品名里有没有这个药。登记名和成分名都可能带盐（OSIMERTINIB MESYLATE）。 */
export function fdaMatches(name: string, terms: readonly string[]): boolean {
  const wanted = fdaName(name);
  if (!wanted) return false;
  const same = (long: string, short: string) => long === short || long.startsWith(`${short} `) || long.startsWith(`${short}-`);
  return terms.some((term) => same(term, wanted) || (term.length >= 6 && same(wanted, term)));
}

const NOT_A_DRUG = new Set(["治疗", "用于", "上市", "一线", "加速", "批准", "中国", "英国", "欧盟", "美国"]);

/** 大事记标题里写明获批的药名。英文通用名写在 en 里，登记用的是英文。 */
export function approvedNames(items: readonly { kind?: string; title?: string; en?: readonly string[] }[]): string[] {
  const names: string[] = [];
  for (const item of items) {
    if (item.kind !== "药物" || !item.title || !/获批|批准/.test(item.title)) continue;
    for (const part of item.title.split(/获批|批准/)[0]!.split("联合")) {
      const tokens = part.replace(/[A-Za-z0-9/+.-]+/g, " ").replace(/附条件|首个适应症|双抗|国产|口服|获/g, " ").match(/[\u4e00-\u9fff]{2,}/g) ?? [];
      const name = tokens.filter((token) => !NOT_A_DRUG.has(token)).at(-1);
      if (name) names.push(name);
    }
    for (const alias of item.en ?? []) if (alias.trim()) names.push(alias.trim());
  }
  return [...new Set(names)];
}

export function matchesApproved(name: string, aliases: readonly string[], approved: readonly string[]): boolean {
  const keys = [name, ...aliases].map((item) => drugKey(item)).filter((item) => item.length >= 2);
  return approved.some((item) => {
    const token = drugKey(item);
    if (token.length < 2) return false;
    return keys.some((key) => {
      if (key === token) return true;
      const [short, long] = key.length <= token.length ? [key, token] : [token, key];
      const min = /[\u4e00-\u9fff]/.test(short) ? 2 : 6;
      return short.length >= min && long.includes(short);
    });
  });
}

export interface DatedTrial {
  phases: string[];
  status: string;
  updated: string;
  start: string | null;
  end: string | null;
  endType: string | null;
}

/** 在研：有正在做或准备做的试验，或最近两年刚做完。已获批的、停掉的和早就做完没有下文的都不算。 */
export function listable(studies: readonly DatedTrial[], today: string, approved: boolean): boolean {
  if (approved || studies.some((study) => phaseOf(study.phases) >= 4)) return false;
  return studies.some((study) => ACTIVE.has(study.status) || study.status === "NOT_YET_RECRUITING"
    || (study.status === "COMPLETED" && (study.end ?? "") >= twoYearsBefore(today)));
}

function covers(phases: readonly string[], phase: number): boolean {
  return phases.some((item) => (PHASE_NUMBER[item] ?? 0) === phase);
}

/** 还没开始的试验：日子已经过了还没招募的，写原计划。 */
const plannedWord = (month: string) => month < new Date().toISOString().slice(0, 7) ? "原计划" : "预计";

/** 某一期下面的时间：完成的写起止，进行中的写开始和预计结束，没开始的写预计开始。 */
export function phaseLine(studies: readonly DatedTrial[], phase: number): string {
  const rows = studies.filter((study) => covers(study.phases, phase));
  const done = rows.filter((study) => study.status === "COMPLETED" && monthOf(study.start));
  const running = rows.filter((study) => ACTIVE.has(study.status));
  const parts: string[] = [];
  if (done.length) {
    const start = done.map((study) => monthOf(study.start)!).sort()[0]!;
    const end = done.map((study) => monthOf(study.end)).filter((date): date is string => !!date).sort().at(-1);
    parts.push(end ? `${start} 至 ${end}` : start);
  }
  if (running.length) {
    const start = running.map((study) => monthOf(study.start)).filter((date): date is string => !!date).sort()[0];
    const end = running.map((study) => monthOf(study.end)).filter((date): date is string => !!date).sort().at(-1);
    const estimated = running.some((study) => study.endType !== "ACTUAL");
    if (start && end) parts.push(estimated ? `${start} 起，预计 ${end}` : `${start} 至 ${end}`);
    else if (start) parts.push(`${start} 起`);
  }
  const first = (status: string) => rows.filter((study) => study.status === status).map((study) => monthOf(study.start)).filter((date): date is string => !!date).sort()[0];
  if (!parts.length) {
    const planned = first("NOT_YET_RECRUITING");
    const unknown = first("UNKNOWN");
    if (planned) parts.push(`${plannedWord(planned)} ${planned} 开始`);
    else if (unknown) parts.push(`${unknown} 起，登记后来没更新`);
  }
  return parts.join("；");
}

/** 把登记里的升按小数点挪三位写成毫升，不另做统计。移不动就返回空。 */
export function literShift(raw: string): string | null {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(raw.trim());
  if (!match) return null;
  const fraction = (match[3] ?? "").padEnd(3, "0");
  const digits = `${match[2]}${fraction.slice(0, 3)}`.replace(/^0+(?=\d)/, "");
  const rest = fraction.slice(3).replace(/0+$/, "");
  return `${match[1]}${rest ? `${digits}.${rest}` : digits}`;
}

export interface PlotPoint {
  label: string;
  /** 轴上的位置，用登记里的数；升只做单位换算。 */
  value: number;
  low: number | null;
  high: number | null;
  text: string;
  raw: string;
}

export interface Plot {
  title: string;
  unit: string;
  fromLiters: boolean;
  timeFrame: string;
  points: PlotPoint[];
}

function bound(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && /^-?\d+(?:\.\d+)?$/.test(value)) return Number(value);
  return null;
}

function point(label: string, raw: string, unit: string, lowRaw: unknown, highRaw: unknown): PlotPoint | null {
  if (!/^-?\d+(?:\.\d+)?$/.test(raw)) return null;
  const low = bound(lowRaw);
  const high = bound(highRaw);
  if (unit === "L") {
    const shifted = literShift(raw);
    const lowText = typeof lowRaw === "string" ? literShift(lowRaw) : null;
    const highText = typeof highRaw === "string" ? literShift(highRaw) : null;
    if (!shifted) return null;
    return {
      label, value: Number(shifted), text: shifted, raw,
      low: lowText ? Number(lowText) : null,
      high: highText ? Number(highText) : null,
    };
  }
  return { label, value: Number(raw), text: raw, raw, low, high };
}

/** 只取登记结果里写明的数值。标准差不当成置信区间，也不自己算。 */
export function resultPlots(results: unknown): Plot[] {
  const measures = asRecord(asRecord(results).outcomeMeasuresModule).outcomeMeasures;
  if (!Array.isArray(measures)) return [];
  const plots: Plot[] = [];
  for (const measure of measures) {
    const row = asRecord(measure);
    const param = text(row.paramType);
    if (!/MEAN|MEDIAN/i.test(param)) continue;
    const groups = new Map((Array.isArray(row.groups) ? row.groups : []).map((group) => {
      const item = asRecord(group);
      return [text(item.id), text(item.title)] as const;
    }));
    const unit = text(row.unitOfMeasure);
    const classes = Array.isArray(row.classes) ? row.classes : [];
    const measurements = asRecord(asRecord(classes[0]).categories && Array.isArray(asRecord(classes[0]).categories) ? (asRecord(classes[0]).categories as unknown[])[0] : undefined).measurements;
    const points: PlotPoint[] = [];
    for (const measurement of Array.isArray(measurements) ? measurements : []) {
      const item = asRecord(measurement);
      const made = point(groups.get(text(item.groupId)) || text(item.groupId), text(item.value), unit, item.lowerLimit, item.upperLimit);
      if (made) points.push(made);
    }
    if (points.length) plots.push({ title: text(row.title), unit: unit === "L" ? "mL" : unit, fromLiters: unit === "L", timeFrame: text(row.timeFrame), points });
  }
  return plots;
}

export function countSummary(results: unknown): string {
  const measures = asRecord(asRecord(results).outcomeMeasuresModule).outcomeMeasures;
  if (!Array.isArray(measures)) return "";
  const measure = measures.map(asRecord).find((item) => text(item.paramType) === "COUNT_OF_PARTICIPANTS");
  if (!measure) return "";
  const groups = new Map((Array.isArray(measure.groups) ? measure.groups : []).map((group) => {
    const item = asRecord(group);
    return [text(item.id), armLabel(text(item.title))] as const;
  }));
  const denoms = new Map<string, string>();
  const denomList = Array.isArray(measure.denoms) ? measure.denoms : [];
  for (const count of Array.isArray(asRecord(denomList[0]).counts) ? asRecord(denomList[0]).counts as unknown[] : []) {
    const item = asRecord(count);
    denoms.set(text(item.groupId), text(item.value));
  }
  const classes = Array.isArray(measure.classes) ? measure.classes : [];
  const first = asRecord(classes[0]);
  const title = text(first.title) === "Any TEAE" ? "任一治疗期不良事件" : text(first.title);
  const measurements = asRecord(Array.isArray(first.categories) ? first.categories[0] : undefined).measurements;
  const parts = (Array.isArray(measurements) ? measurements : []).flatMap((measurement) => {
    const item = asRecord(measurement);
    const value = text(item.value);
    if (!value) return [];
    const denom = denoms.get(text(item.groupId));
    return [`${groups.get(text(item.groupId)) || "一组"} ${value}${denom ? `/${denom}` : ""}`];
  });
  return parts.length ? `${title}：${parts.join("，")}` : "";
}

export function armLabel(title: string): string {
  const label = title
    .replace(/\bQD\b/g, "每天 1 次")
    .replace(/\bBID\b/g, "每天 2 次")
    .replace(/\bTID\b/g, "每天 3 次")
    .replace(/placebo/ig, "安慰剂")
    .replace(/INS018_055\s*/ig, "")
    .replace(/\s+/g, " ")
    .trim();
  return label || title;
}

export interface Arm { label: string; type: string; description: string }
export interface Outcome { measure: string; timeFrame: string }
export interface Site { facility: string; city: string; country: string }
export interface Official { name: string; role: string; affiliation: string }
export interface StudyRecord {
  nctId: string;
  /** 列表页用来判断牵头方和药物；档案从库里读出时留空。 */
  lead: string;
  interventions: Array<{ type: string; name: string; others?: string[] }>;
  /** 只在抓取时用来识别 2a 期，不单独入库。 */
  officialTitle: string;
  title: string;
  status: string;
  phases: string[];
  conditions: string[];
  start: string | null;
  startType: string | null;
  end: string | null;
  endType: string | null;
  updated: string;
  enrollment: number | null;
  allocation: string | null;
  model: string | null;
  masking: string | null;
  arms: Arm[];
  inclusion: string;
  exclusion: string;
  primary: Outcome[];
  secondary: Outcome[];
  sites: Site[];
  officials: Official[];
  plots: Plot[];
  counts: string;
  pmids: string[];
}

function dateOf(value: unknown): { date: string | null; type: string | null } {
  const row = asRecord(value);
  return { date: text(row.date) || null, type: text(row.type) || null };
}

function outcomes(value: unknown): Outcome[] {
  return (Array.isArray(value) ? value : []).flatMap((item) => {
    const row = asRecord(item);
    const measure = text(row.measure);
    return measure ? [{ measure, timeFrame: text(row.timeFrame) }] : [];
  });
}

function splitCriteria(value: string): { inclusion: string; exclusion: string } {
  const match = /exclusion criteria\s*:/i.exec(value);
  if (!match) return { inclusion: value.replace(/inclusion criteria\s*:/i, "").trim(), exclusion: "" };
  return {
    inclusion: value.slice(0, match.index).replace(/inclusion criteria\s*:/i, "").trim(),
    exclusion: value.slice(match.index + match[0].length).trim(),
  };
}

export function parseStudy(raw: unknown): StudyRecord | null {
  const root = asRecord(raw);
  const protocol = asRecord(root.protocolSection);
  const id = asRecord(protocol.identificationModule);
  const nctId = text(id.nctId);
  if (!nctId) return null;
  const officialTitle = text(id.officialTitle);
  const briefTitle = text(id.briefTitle);
  const status = asRecord(protocol.statusModule);
  const design = asRecord(protocol.designModule);
  const info = asRecord(design.designInfo);
  const masking = asRecord(info.maskingInfo);
  const enrollment = asRecord(design.enrollmentInfo);
  const start = dateOf(status.startDateStruct);
  const completion = dateOf(status.completionDateStruct);
  const primaryCompletion = dateOf(status.primaryCompletionDateStruct);
  const end = completion.date ? completion : primaryCompletion;
  const updated = dateOf(status.lastUpdatePostDateStruct);
  const criteria = splitCriteria(text(asRecord(protocol.eligibilityModule).eligibilityCriteria));
  const arms = (Array.isArray(asRecord(protocol.armsInterventionsModule).armGroups) ? asRecord(protocol.armsInterventionsModule).armGroups as unknown[] : []).flatMap((item) => {
    const row = asRecord(item);
    const label = text(row.label);
    return label ? [{ label, type: text(row.type), description: text(row.description) }] : [];
  });
  const contacts = asRecord(protocol.contactsLocationsModule);
  const sites = (Array.isArray(contacts.locations) ? contacts.locations : []).flatMap((item) => {
    const row = asRecord(item);
    const facility = text(row.facility);
    return facility ? [{ facility, city: text(row.city), country: text(row.country) }] : [];
  });
  const officials = (Array.isArray(contacts.overallOfficials) ? contacts.overallOfficials : []).flatMap((item) => {
    const row = asRecord(item);
    const name = text(row.name);
    return name ? [{ name, role: text(row.role), affiliation: text(row.affiliation) }] : [];
  });
  const references = asRecord(protocol.referencesModule).references;
  const count = bound(enrollment.count);
  const phases = strings(design.phases);
  // 2a 只写在官方标题里。塞进期别，页面才不会把已完成的 2a 显示成普通 2 期。
  if (/phase\s*(?:iia|2a)\b|2a\s*期/i.test(`${officialTitle}\n${briefTitle}`)) phases.push("IIA");
  const sponsor = asRecord(asRecord(protocol.sponsorCollaboratorsModule).leadSponsor);
  const armModule = asRecord(protocol.armsInterventionsModule);
  const interventions = (Array.isArray(armModule.interventions) ? armModule.interventions : []).flatMap((item) => {
    const row = asRecord(item);
    return text(row.name) && text(row.type) ? [{ type: text(row.type), name: text(row.name), others: strings(row.otherNames) }] : [];
  });
  return {
    nctId,
    lead: text(sponsor.name),
    interventions,
    officialTitle,
    title: briefTitle || officialTitle,
    status: text(status.overallStatus),
    phases,
    conditions: strings(asRecord(protocol.conditionsModule).conditions),
    start: start.date,
    startType: start.type,
    end: end.date,
    endType: end.type,
    updated: updated.date ?? "",
    enrollment: count === null ? null : Math.round(count),
    allocation: text(info.allocation) || null,
    model: text(info.interventionModel) || null,
    masking: text(masking.masking) || null,
    arms,
    inclusion: criteria.inclusion,
    exclusion: criteria.exclusion,
    primary: outcomes(asRecord(protocol.outcomesModule).primaryOutcomes),
    secondary: outcomes(asRecord(protocol.outcomesModule).secondaryOutcomes),
    sites,
    officials,
    plots: resultPlots(root.resultsSection),
    counts: countSummary(root.resultsSection),
    pmids: (Array.isArray(references) ? references : []).flatMap((item) => {
      const pmid = text(asRecord(item).pmid);
      return pmid ? [pmid] : [];
    }),
  };
}

function asTrial(study: StudyRecord): Trial {
  return {
    nctId: study.nctId,
    title: `${study.title} ${study.officialTitle}`,
    lead: study.lead,
    phases: study.phases,
    interventions: study.interventions,
    conditions: study.conditions,
    updated: study.updated,
  };
}

export interface DrugGroup { key: string; name: string; aliases: Set<string>; studies: StudyRecord[] }

/**
 * 按药归并。试验里写明的别名如果也是这家公司另一项试验的药名，就是同一个药（AK112 和 Ivonescimab）。
 * 药名先取通用名，没有就取用得最多的写法。
 */
export function groupStudies(studies: readonly StudyRecord[]): DrugGroup[] {
  const rows = studies.map((study) => ({ study, names: studiedNames(asTrial(study)) }));
  const known = new Set(rows.flatMap((row) => row.names.map(drugKey)));
  const parent = new Map<string, string>();
  const root = (key: string): string => {
    const up = parent.get(key);
    return up && up !== key ? root(up) : key;
  };
  for (const { study, names } of rows) {
    for (const name of names) {
      const listed = study.interventions.find((item) => item.name.startsWith(name))?.others ?? [];
      for (const other of [...listed, ...otherNames(name)]) {
        const key = drugKey(other);
        if (key.length >= 4 && known.has(key) && root(key) !== root(drugKey(name))) parent.set(root(key), root(drugKey(name)));
      }
    }
  }
  const merged = new Map<string, { counts: Map<string, number>; studies: Set<StudyRecord> }>();
  for (const { study, names } of rows) {
    for (const raw of names) {
      const id = root(drugKey(raw));
      const group = merged.get(id) ?? { counts: new Map<string, number>(), studies: new Set<StudyRecord>() };
      const name = displayName(raw);
      group.counts.set(name, (group.counts.get(name) ?? 0) + 1);
      for (const other of otherNames(raw)) group.counts.set(other, group.counts.get(other) ?? 0);
      group.studies.add(study);
      merged.set(id, group);
    }
  }
  return [...merged.values()].map(({ counts, studies: own }) => {
    const generic = (name: string) => Number(/^[A-Za-z]{6,}(?: [A-Za-z]{6,})?$/.test(name));
    const names = [...counts].sort((a, b) => generic(b[0]) - generic(a[0]) || b[1] - a[1] || a[0].length - b[0].length || a[0].localeCompare(b[0])).map(([name]) => name);
    // 只差大小写、空格或剂型的写法不算另一个名字。
    const aliases = [...new Map(names.map((name) => [drugKey(name), name] as const).reverse()).values()].reverse();
    return { key: drugKey(names[0]!), name: names[0]!, aliases: new Set(aliases), studies: [...own] };
  });
}

export function phaseLabel(study: { phases: string[]; title: string }): string {
  const phase = phaseOf(study.phases);
  if (!phase) return "未公布期别";
  if (phase === 2 && (study.phases.includes("IIA") || /phase\s*(?:iia|2a)\b|2a\s*期/i.test(study.title))) return "2a 期";
  return `${phase} 期`;
}

const KNOWN_SITES: Array<[RegExp, string]> = [
  [/peking union medical college/i, "北京协和"],
  [/xiangya hospital/i, "湘雅"],
  [/west china hospital/i, "华西"],
  [/shanghai chest hospital/i, "上海市胸科"],
];

const COUNTRIES = new Map([["turkey (türkiye)", "土耳其"], ["korea, republic of", "韩国"], ["russian federation", "俄罗斯"], ["hong kong", "中国香港"], ["the gambia", "冈比亚"], ["bosnia and herzegovina", "波黑"], ["democratic republic of the congo", "刚果（金）"]]);
for (let i = 0; i < 676; i++) {
  const code = String.fromCharCode(65 + Math.floor(i / 26), 65 + i % 26);
  const en = new Intl.DisplayNames("en", { type: "region", fallback: "none" }).of(code);
  if (en) COUNTRIES.set(en.toLowerCase(), new Intl.DisplayNames("zh-CN", { type: "region" }).of(code)!);
}
const countryZh = (name: string) => COUNTRIES.get(name.toLowerCase()) ?? name;

export function siteLine(sites: readonly Site[]): string {
  if (!sites.length) return "";
  const countries = [...new Set(sites.map((site) => site.country).filter(Boolean))];
  const place = countries.length > 4 ? `${countries.length} 个国家和地区` : countries.map(countryZh).join("、");
  const known: string[] = [];
  for (const [pattern, name] of KNOWN_SITES) {
    if (sites.some((site) => pattern.test(site.facility)) && !known.includes(name)) known.push(name);
  }
  const head = `${place ? `${place} ` : ""}${sites.length} 家医院`;
  return known.length ? `${head}，包括${known.join("、")}` : head;
}

/** 给解读模型的登记文本，单位和页面上一致。 */
export function registryText(study: StudyRecord): string {
  const lines = [
    `来源 ${study.nctId}`,
    study.title,
    [study.status, ...study.phases].filter(Boolean).join(" "),
    `开始 ${study.start ?? ""} ${study.startType ?? ""} 结束 ${study.end ?? ""} ${study.endType ?? ""}`.trim(),
    study.enrollment != null ? `人数 ${study.enrollment}` : "",
    `分组 ${study.allocation ?? ""} ${study.model ?? ""} ${study.masking ?? ""} ${study.arms.length} 组`.trim(),
    ...study.arms.map((arm) => `组别 ${arm.label} ${arm.type} ${arm.description}`.trim()),
    study.inclusion ? `入组 ${study.inclusion.slice(0, 1500)}` : "",
    study.exclusion ? `排除 ${study.exclusion.slice(0, 1500)}` : "",
    ...study.primary.map((item) => `主要终点 ${item.measure} ${item.timeFrame}`.trim()),
    ...study.secondary.slice(0, 8).map((item) => `次要终点 ${item.measure} ${item.timeFrame}`.trim()),
    study.sites.length ? `医院 ${siteLine(study.sites)}` : "",
    ...study.officials.map((official) => `负责人 ${official.name} ${official.affiliation}`.trim()),
    ...study.plots.map((plot) => `${plot.title} 单位 ${plot.unit} ${plot.points.map((point) => `${point.label} ${point.text}`).join(" ")}`.trim()),
    study.counts,
    ...study.pmids.map((id) => `来源 PMID${id}`),
  ];
  return lines.filter(Boolean).join("\n");
}

/** 终点名称改成中文。对不上的不照抄英文原句。 */
export function outcomeZh(measure: string): string {
  const text = measure.trim();
  if (!text) return "";
  if (/percentage of (?:participants|subjects) who (?:had|have) at least 1 treatment-emergent adverse event|rate of treatment-emergent adverse events/i.test(text)) return "至少出现一次治疗期不良事件的患者比例";
  if (/annual rate of forced vital capacity|forced vital capacity \(FVC/i.test(text)) return "一年内肺活量（FVC）的下降速度";
  if (/dose-limiting toxicit/i.test(text)) return "剂量限制性毒性（DLT）的发生率";
  if (/recommended phase 2 dose/i.test(text)) return "推荐的 2 期剂量（RP2D）";
  if (/serious adverse event/i.test(text)) return "严重不良事件的发生率";
  if (/adverse event/i.test(text)) return "不良事件的发生情况";
  if (/vital sign/i.test(text)) return "生命体征等有无临床显著变化";
  if (/maximum concentration|\bcmax\b/i.test(text)) return "最高血药浓度（Cmax）";
  if (/area under the concentration|\bauc\b/i.test(text)) return "血药浓度-时间曲线下面积（AUC）";
  if (/half-life/i.test(text)) return "终末半衰期";
  if (/overall response rate|\borr\b/i.test(text)) return "客观缓解率（ORR）";
  if (/progression-free survival|\bpfs\b/i.test(text)) return "无进展生存期（PFS）";
  if (/\boverall survival\b|\bos\b/i.test(text)) return "总生存期（OS）";
  if (/[\u4e00-\u9fff]/.test(text)) return text;
  return "";
}

function primaryLine(outcomes: readonly Outcome[]): string {
  return outcomeZh(outcomes[0]?.measure ?? "");
}

function secondaryLine(outcomes: readonly Outcome[]): string {
  if (!outcomes.length) return "";
  if (outcomes.some((item) => /fvc|forced vital capacity/i.test(item.measure))) return outcomes.length > 1 ? "肺活量（FVC）变化等" : "肺活量（FVC）变化";
  const lines = [...new Set(outcomes.map((item) => outcomeZh(item.measure)).filter(Boolean))];
  if (!lines.length) return "";
  return lines.slice(0, 3).join("；") + (lines.length > 3 ? "等" : "");
}

/** 入组、排除只留能确定译出的短句。专业名词保留，译不出的英文整句不展示。 */
export function criteriaZh(text: string): string {
  const out: string[] = [];
  for (const line of text.split(/\n+/)) {
    const zh = clauseZh(line);
    if (zh && !out.includes(zh)) out.push(zh);
  }
  return out.join("；");
}

function clauseZh(line: string): string | null {
  const text = line.replace(/^\s*\d+\.\s*/, "").trim();
  if (!text || /other protocol inclusion and exclusion criteria may apply/i.test(text)) return null;
  if (/^meeting all of the following/i.test(text)) return null;
  const found = (pattern: RegExp) => pattern.exec(text);
  let match = found(/aged\s*[≥>=]\s*(\d+)\s*years/i) ?? found(/\bage[d]?\s*[≥>=]\s*(\d+)\b/i);
  if (match) return `${match[1]} 岁以上`;
  if (/diagnosis of IPF|idiopathic pulmonary fibrosis/i.test(text)) return "按国际指南确诊 IPF";
  if (/in a stable condition/i.test(text)) return "病情稳定";
  match = found(/pirfenidone or nintedanib[\s\S]*?(\d+)\s*weeks/i);
  if (match) return `背景使用吡非尼酮或尼达尼布的，方案稳定超过 ${match[1]} 周可以入组`;
  match = found(/DLCO[\s\S]{0,80}?[≥>=]\s*(\d+)\s*%\s*and\s*<\s*(\d+)\s*%/i);
  if (match) return `DLCO 为预计值的 ${match[1]}%–${match[2]}%`;
  match = found(/FEV1\s*\/\s*FVC[\s\S]{0,40}?>\s*([0-9.]+)/i);
  if (match) return `FEV1/FVC > ${match[1]}`;
  match = found(/FVC\s*[≥>=]\s*(\d+)\s*%/i);
  if (match) return `FVC ≥ 预计值 ${match[1]}%`;
  match = found(/acute\s+(?:IPF\s+)?exacerbation\s+within\s+(\d+)\s+months/i);
  if (match) return `${match[1]} 个月内急性加重`;
  match = found(/refrain from smoking within\s+(\d+)\s+months/i);
  if (match) return `筛查前 ${match[1]} 个月内不能戒烟`;
  if (/pregnant or (?:nursing|breastfeeding)/i.test(text)) return "妊娠或哺乳";
  if (/abnormal ECG/i.test(text)) return "心电图异常";
  match = found(/ECOG[\s\S]{0,60}?[≤<=]\s*(\d+)/i);
  if (match) return `ECOG 体能评分 ≤ ${match[1]}`;
  match = found(/life expectancy[\s\S]{0,40}?[≥>=]\s*(\d+)\s*months/i);
  if (match) return `预期生存 ≥ ${match[1]} 个月`;
  if (/measurable disease/i.test(text)) return "有可测量病灶";
  if (/histolog\w+ or cytolog\w+ confirmed/i.test(text)) return "经病理或细胞学确诊";
  return null;
}

const DISEASES: Array<[RegExp, string]> = [
  [/idiopathic pulmonary fibrosis|\bipf\b/i, "特发性肺纤维化"],
  [/progressive pulmonary fibrosis|\bppf\b/i, "进展性肺纤维化"],
  [/pulmonary fibrosis/i, "肺纤维化"],
  [/non[- ]small[- ]cell lung|\bnsclc\b/i, "非小细胞肺癌"],
  [/small[- ]cell lung/i, "小细胞肺癌"],
  [/lung cancer/i, "肺癌"],
  [/breast cancer/i, "乳腺癌"],
  [/hepatocellular|\bhcc\b|primary liver cancer/i, "肝细胞癌"],
  [/gastric|gastroesophageal|stomach cancer/i, "胃癌"],
  [/colorectal/i, "结直肠癌"],
  [/pancreatic/i, "胰腺癌"],
  [/prostate/i, "前列腺癌"],
  [/ovarian/i, "卵巢癌"],
  [/esophageal|oesophageal/i, "食管癌"],
  [/cervical cancer/i, "宫颈癌"],
  [/melanoma/i, "黑色素瘤"],
  [/hodgkin/i, "霍奇金淋巴瘤"],
  [/multiple myeloma/i, "多发性骨髓瘤"],
  [/lymphoma/i, "淋巴瘤"],
  [/nasopharyngeal/i, "鼻咽癌"],
  [/solid tumors?/i, "实体瘤"],
  [/type 2 diabetes|\bt2dm\b/i, "2 型糖尿病"],
  [/diabetes/i, "糖尿病"],
  [/ulcerative colitis/i, "溃疡性结肠炎"],
  [/rheumatoid arthritis/i, "类风湿关节炎"],
  [/atopic dermatitis/i, "特应性皮炎"],
  [/psoriasis/i, "银屑病"],
  [/chronic obstructive|\bcopd\b/i, "慢阻肺"],
  [/asthma/i, "哮喘"],
  [/obesity|overweight/i, "肥胖"],
  [/alzheimer/i, "阿尔茨海默病"],
  [/parkinson/i, "帕金森病"],
];

/** 适应症用中文病名。健康志愿者不显示。没有把握的不猜，调用方就留空。 */
export function conditionZh(name: string): string {
  const text = name.trim();
  if (!text || /healthy|volunteer/i.test(text)) return "";
  const cjk = (text.match(/[\u4e00-\u9fff]/g) ?? []).length;
  const latin = (text.match(/[A-Za-z]/g) ?? []).length;
  if (cjk >= 2 && cjk >= latin) return text;
  const disease = DISEASES.find(([pattern]) => pattern.test(text))?.[1];
  if (!disease) return "";
  const marker = /triple[- ]negative/i.test(text) ? "三阴性" : /her2[- ]positive/i.test(text) ? "HER2 阳性" : "";
  const locally = /locally advanced/i.test(text);
  const advanced = /advanced/i.test(text);
  const metastatic = /metastatic/i.test(text);
  const stage = locally && metastatic ? "局部晚期或转移性" : locally ? "局部晚期" : advanced && metastatic ? "晚期或转移性" : advanced ? "晚期" : metastatic ? "转移性" : "";
  return `${marker}${stage}${disease}`;
}

/** 解读里的英文标题和网址拿掉。剩下的句子若几乎全是英文，整句不用。 */
export function proseZh(text: string): string {
  const cleaned = text
    .replace(/[，,]?\s*题为\s*[“"][^"”]+[”"]/g, "")
    .replace(/，?\s*后者经\s*https?:\/\/\S+\s*访问/g, "")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/[“"][A-Za-z][^"”]{20,}[”"]/g, "")
    .replace(/([，,])?\s*材料(?:未说明|没有写)[^。！？]*([。！？])?/g, (_all, comma: string | undefined, end: string | undefined) => (comma && end ? end : ""));
  const kept = cleaned.split(/(?<=[。！？])/).map((part) => part.trim()).filter((part) => {
    const cjk = (part.match(/[\u4e00-\u9fff]/g) ?? []).length;
    const latin = (part.match(/[A-Za-z]/g) ?? []).length;
    return cjk > 0 && cjk * 2 >= latin;
  });
  return kept.join("").replace(/[，,]\s*[，,]/g, "，").replace(/\s{2,}/g, " ").replace(/\s+([，。])/g, "$1").trim();
}

function maskWord(masking: string | null): string {
  if (masking === "SINGLE") return "单盲";
  if (masking === "DOUBLE") return "双盲";
  if (masking === "TRIPLE") return "三盲";
  if (masking === "QUADRUPLE") return "四盲";
  if (masking === "NONE") return "开放";
  return "";
}

export function designLine(study: StudyRecord): string {
  const bits: string[] = [];
  if (study.allocation === "RANDOMIZED") bits.push("随机");
  const mask = maskWord(study.masking);
  if (mask) bits.push(mask);
  if (study.arms.some((arm) => /placebo|安慰剂/i.test(`${arm.type} ${arm.label}`))) bits.push("安慰剂对照");
  const rest: string[] = [];
  if (study.arms.length) rest.push(`${study.arms.length} 组${study.model === "PARALLEL" ? "平行" : ""}`);
  const weeks = /(\d+)\s*weeks/i.exec(`${study.arms.map((arm) => arm.description).join(" ")} ${study.primary.map((item) => item.timeFrame).join(" ")}`);
  if (weeks) rest.push(`用药 ${weeks[1]} 周`);
  return [bits.join("、"), ...rest].filter(Boolean).join("，");
}

/** 登记里的「负责人」常常不是人：「Medical Director」、部门、公司名、客服电话。这些不当人名写。 */
const NOT_PERSON = /director|call cent|\bcall\b|clinical\s*(?:trials?|trail|transparency|registry|reporting|sciences?)|study (?:lead|contact)|registry|transparency|reporting office|medical sciences?|\bdept\b|\d{3}[\s.)-]*\d{3}|\b(?:LLC|L\.L\.\s?C|N\.V|K\.K|Inc|Ltd|GmbH)\b/i;
export const isPerson = (name: string) => !!name.trim() && !NOT_PERSON.test(name);

/** 登记里的组名用固定规则翻常见词，药名、剂量照原样；不调模型。 */
const ARM_WORDS: Array<[RegExp, string]> = [
  [/^\s*(?:Ph(?:ase)?\s*\d[ab]?|Experimental|Active Comparator|Placebo Comparator)\s*:\s*/i, ""],
  [/\bstandard of care\b|\bSOC\b/gi, "标准治疗"],
  [/\binvestigator'?s choice\b|\binvestigator[- ]selected therapy\b|\binvestigator[- ]choice\b/gi, "研究者选择"],
  [/\bmatching placebo\b|\bplacebo\b/gi, "安慰剂"],
  [/\bmultiple ascending dose\b|\bMAD\b/g, "多剂量递增"],
  [/\bsingle ascending dose\b|\bSAD\b/g, "单剂量递增"],
  [/\bdose escalation\b/gi, "剂量递增"],
  [/\bdose expansion\b/gi, "剂量扩展"],
  [/\bstep[- ]up dosing\b/gi, "逐步加量"],
  [/\bmonotherapy\b/gi, "单药"],
  [/\bin combination with\b/gi, "联合"],
  [/\blow dose\b/gi, "低剂量"],
  [/\bhigh dose\b/gi, "高剂量"],
  [/\bdose(?: level)?\s*([0-9A-Z]{1,2})\b/gi, "剂量 $1"],
  [/\bcohort\s*([0-9A-Z]{1,2})\b/gi, "队列 $1"],
  [/\bpart\s*([0-9A-Z]{1,2})\b/gi, "第 $1 部分"],
  [/\barm\s*([0-9A-Z]{1,2})\b/gi, "$1 组"],
  [/\b(?:treatment )?group\s*([0-9A-Z]{1,2})\b/gi, "$1 组"],
  [/\btreatment\s*([0-9A-Z]{1,2})\b/gi, "治疗 $1"],
  [/\s+group$/i, " 组"],
  [/\bsodium chloride\b/gi, "生理盐水"],
];
export function armZh(label: string): string {
  return ARM_WORDS.reduce((text, [pattern, zh]) => text.replace(pattern, zh), label).replace(/\s{2,}/g, " ").replace(/^[\s:：-]+|[\s:：-]+$/g, "").trim() || label;
}

export interface TrialScheme {
  nctId: string;
  phase: string;
  enrollment: number | null;
  who: string;
  split: string;
  arms: Array<{ label: string; role: string; control: boolean }>;
  /** 画不下的组数。 */
  more: number;
  primary: string;
  weeks: string | null;
}

const ROLE: Record<string, string> = {
  EXPERIMENTAL: "用药组", ACTIVE_COMPARATOR: "阳性对照", PLACEBO_COMPARATOR: "安慰剂对照", SHAM_COMPARATOR: "假处理对照", NO_INTERVENTION: "不干预", OTHER: "其他",
};
const SCHEME_ARMS = 6;

/** 只用登记里的字段，不让模型写：分组照抄登记的组名，延伸期不算一组。 */
export function trialScheme(study: StudyRecord | undefined, primaryZh: string, who: string): TrialScheme | null {
  const arms = (study?.arms ?? []).filter((arm) => !/extension/i.test(arm.label));
  if (!study || !arms.length) return null;
  return {
    nctId: study.nctId,
    phase: phaseLabel(study),
    enrollment: study.enrollment,
    who,
    // 只写登记里明说的；没写是否随机就不推断。
    split: [study.allocation === "RANDOMIZED" ? "随机分组" : study.allocation === "NON_RANDOMIZED" ? "不随机分组" : arms.length === 1 ? "单组" : "", maskWord(study.masking)].filter(Boolean).join(" · "),
    arms: arms.slice(0, SCHEME_ARMS).map((arm) => {
      const label = armZh(arm.label);
      // 有的登记把标准治疗组、安慰剂组也写成 EXPERIMENTAL，看组名改回对照。
      const named = /^标准治疗|^安慰剂$|研究者选择/.test(label) && arm.type === "EXPERIMENTAL";
      return { label, role: named ? "对照" : ROLE[arm.type] ?? "", control: named || /COMPARATOR|NO_INTERVENTION/.test(arm.type) };
    }),
    more: Math.max(0, arms.length - SCHEME_ARMS),
    // 翻不成中文就照登记的英文写，不说「没写」。
    primary: primaryZh || primaryLine(study.primary) || (study.primary[0]?.measure ?? "").slice(0, 120),
    weeks: weekCount(study.primary[0]?.timeFrame ?? "") ?? null,
  };
}

export function importance(study: StudyRecord): number {
  return (study.plots.length ? 1000 : 0) + phaseOf(study.phases) * 10 + (study.status === "COMPLETED" ? 2 : ACTIVE.has(study.status) ? 1 : 0);
}

/** 解读里出现的每个数字都得在材料里出现过。返回第一个对不上的，没有就返回空。 */
export function unsupportedNumber(section: string, material: string): string | null {
  // 摘要写「36 million」，中文写「3600 万」也算有出处。
  const scaled = [...material.matchAll(/(\d+(?:\.\d+)?)\s*(million|billion)/gi)]
    .map(([, n, unit]) => unit!.toLowerCase() === "million" ? `${Math.round(Number(n) * 1e8) / 1e6}万` : `${Math.round(Number(n) * 1e7) / 1e6}亿`);
  const haystack = [material, ...scaled].join(" ").replace(/,/g, "");
  for (const raw of section.replace(/(\d),(?=\d{3})/g, "$1").match(/\d+(?:\.\d+)?/g) ?? []) {
    const number = raw.replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
    if (!new RegExp(`(?:^|[^\\d.])${number.replace(/\./g, "\\.")}(?:[^\\d.]|$)`).test(haystack)) return number;
  }
  return null;
}

const plain = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "");

/**
 * 逐句把关：数字、英文名词在材料里找不到的句子删掉，说「材料没写」的句子删掉，括号里的英文注释去掉。
 * 弱模型偶尔编一句，不必连累整段。
 */
export function gateText(body: string, material: string): string {
  const haystack = plain(material);
  return body
    // 至少两个字母才算英文注释，Lp(a) 的 (a) 不是。
    .replace(/\s*[（(][a-z][A-Za-z ,.'/-]+[)）]/g, "")
    .replace(/(^|[。！？])\s*(?:根据)?材料(?:显示|指出|提到|称)[，,]?/g, "$1")
    .split(/(?<=[。！？])/)
    .map((part) => part.trim())
    .filter((part) => part && !/材料(?:中|未|没|仅|里)|未(?:说明|提及|明确|披露)|[—–]|不是[^。]{0,40}而是|https?:/.test(part))
    .filter((part) => !unsupportedNumber(part, material) && (part.match(/[A-Za-z][A-Za-z0-9_-]{2,}/g) ?? []).every((word) => haystack.includes(plain(word))))
    .join("");
}

export function aboutDrug(title: string, abstract: string, names: readonly string[]): boolean {
  const haystack = `${title}\n${abstract}`.toLowerCase();
  return names.some((name) => name.trim().length >= 4 && haystack.includes(name.trim().toLowerCase()));
}

/** 论文正文里的图：能在归档里找到图片的才要，图注只留标题那一句。 */
export function figuresFromXml(xml: string, images: ReadonlyMap<string, string>, source: string): Array<{ caption: string; url: string; source: string }> {
  return [...xml.matchAll(/<fig\b[^>]*>([\s\S]*?)<\/fig>/gi)].flatMap((figure) => {
    const body = figure[1] ?? "";
    const plain = (tag: string) => (new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, "i").exec(body)?.[1] ?? "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
    const href = /<graphic\b[^>]*\b(?:xlink:)?href=["']([^"']+)["']/i.exec(body)?.[1] ?? "";
    const url = images.get(href.split("/").pop()!.replace(/\.(?:jpe?g|png|gif|tiff?)$/i, ""));
    const label = plain("label");
    if (!url || !label || /extended|supplement/i.test(label)) return [];
    return [{ caption: `${label} ${plain("title") || plain("p")}`.slice(0, 300), url, source }];
  }).slice(0, 2);
}

export interface PaperInfo {
  title: string;
  journal: string;
  published: string;
  pmid: string;
  doi: string;
  citations: number | null;
  authors: Array<{ name: string; corresponding: boolean; position: string; institution: string; citations?: number | null; hIndex?: number | null }>;
  figures: Array<{ caption: string; url: string; source: string }>;
}

export interface OriginInfo {
  name?: string;
  aliases?: string[];
  kind?: string;
  /** 引进的药：从哪家公司、研究所或大学的哪个项目来。 */
  from?: string;
  /** 自研的过程，或买卖的经过。 */
  history?: Array<{ date: string; text: string; url: string }>;
  /** 已在任一国家上市，就不列入在研。 */
  approved?: { date: string; where: string; url: string };
  /** 不是药，或和别的条目重复：写原因，不列入在研。 */
  skip?: string;
  patent?: { id?: string; url?: string; applicant?: string; date?: string };
  inventors?: string[];
  scientists?: Array<{ name: string; citations?: number; hIndex?: number }>;
  basis?: string;
  /** 查证过、写好的中文解读。有它就不让模型写。 */
  brief?: Partial<Omit<BriefInfo, "indications" | "figures" | "trial" | "chart">> & { indication?: string };
}

export interface BriefInfo {
  intro: string;
  problem: string;
  problemNote: string;
  what: string;
  design: string[];
  innovation: string;
  summary: string;
  indications: Array<{ en: string; zh: string }>;
  /** 最要紧的一个疗效数字，和它的对照。 */
  effect?: string;
  effectNote?: string;
  /** 结果图标题的原文和中文。 */
  chart?: { en: string; zh: string };
  /** 重点试验的中文：入组、排除和终点。 */
  trial: { nctId: string; inclusion: string[]; exclusion: string[]; primary: string[]; secondary: string[] } | null;
  /** 图注原文和中文。 */
  figures: Array<{ en: string; zh: string }>;
}

export interface Dossier {
  slug: string;
  key: string;
  path: string;
  company: string;
  name: string;
  aliases: string[];
  kicker: string;
  intro: string | null;
  facts: Array<{ label: string; value: string; note: string }>;
  what: string | null;
  design: string[];
  innovation: string | null;
  trials: Array<{ nctId: string; heading: string; rows: Array<{ dt: string; dd: string }> }>;
  results: { caption: string; unit: string; points: PlotPoint[]; aside: string } | null;
  summary: string | null;
  origin: { title: string; rows: Array<{ dt: string; text: string; href?: string }> } | null;
  /** 试验论文的图放在「结果」，其余放在「怎么设计出来的」。 */
  figures: Array<{ src: string; caption: string; results: boolean }>;
  timeline: Array<{ date: string; label: string }>;
  /** 按登记画的主要试验示意图：谁入组、怎么分组、每组用什么、看什么终点。没有原图时放在主卡上。 */
  scheme: TrialScheme | null;
  /** 接下来要看的：还没出、或出了还没公布的主要结果。loadDossier 读登记原文后填上。 */
  ahead?: Catalyst[];
  links: Array<{ href: string; label: string }>;
}

function signed(text: string): string {
  if (!text) return text;
  return text.startsWith("-") ? text.replace("-", "−") : `+${text.replace(/^\+/, "")}`;
}

function indicationOf(study: StudyRecord | undefined, brief: BriefInfo | null): string {
  const name = study?.conditions[0] ?? "";
  const right = name.toLowerCase().trim();
  const translated = brief?.indications.find((item) => {
    const en = item.en.toLowerCase().trim();
    return !!item.zh && en.length >= 4 && right.length >= 4 && (en === right || en.includes(right) || right.includes(en));
  });
  return translated?.zh || conditionZh(name);
}

function authorPlace(institution: string): string {
  if (/peking union medical college/i.test(institution)) return "北京协和医院";
  return institution;
}

function authorsOf(papers: readonly PaperInfo[]): string {
  const lines = [...new Set(papers.flatMap((paper) => paper.authors.filter((author) => author.corresponding).map((author) => {
    const role = author.position === "first" ? "论文第一作者兼通讯作者" : "论文通讯作者";
    const place = authorPlace(author.institution);
    const stats = [author.citations != null ? `总被引 ${author.citations.toLocaleString("zh-CN")}` : "", author.hIndex != null ? `h 指数 ${author.hIndex}` : ""].filter(Boolean).join("，");
    const note = [place, stats].filter(Boolean).join("，");
    return `${role}是 ${author.name}${note ? `（${note}）` : ""}`;
  })))];
  return lines.join("；");
}

function weekCount(timeFrame: string): string | undefined {
  return [...timeFrame.matchAll(/week\s*(\d+)|(\d+)\s*weeks?/gi)].map((match) => match[1] ?? match[2]!).filter((value) => value !== "0").at(-1);
}

const JOURNALS: Record<string, string> = {
  "nat med": "Nature Medicine",
  "nat biotechnol": "Nature Biotechnology",
};

/** 出版社图片服务器上取来的图没有图注，只知道是第几张。不放进给模型的材料，免得只为它重写解读。 */
export const BARE_CAPTION = /^(?:Fig\. 1|Graphical abstract)$/;

export function journalName(name: string): string {
  return JOURNALS[name.trim().toLowerCase()] ?? name.replace(/ \(.*$/, "").replace(/\s+:\s.*$/, "").replace(/\.$/, "").replace(/\b(?!of\b|and\b|the\b|in\b|for\b|on\b)[a-z]/g, (letter) => letter.toUpperCase());
}

/** 结果图只画疗效：药代和不良事件不画，要有两组以上可比，分组名太长的也不画。 */
export function chartOf(study: StudyRecord | undefined): Plot | null {
  const plots = (study?.plots ?? []).filter((plot) => plot.points.length > 1
    && !/concentration|\bauc|cmax|tmax|half-life|clearance|pharmacokinetic|accumulation|adverse|toxicit|teae/i.test(plot.title)
    && plot.points.every((point) => armLabel(point.label).length <= 40));
  return plots.find((plot) => plot.fromLiters && /absolute/i.test(plot.title)) ?? plots[0] ?? null;
}

/** 肺活量的疗效由程序直接算；别的指标有高有低才算好，由解读来写。 */
function efficacy(plot: Plot | null): { value: string; note: string } | null {
  if (!plot?.fromLiters) return null;
  const placebo = plot.points.find((point) => /placebo|安慰剂/i.test(point.label));
  const best = plot.points.filter((point) => point !== placebo).sort((a, b) => b.value - a.value)[0];
  if (!best) return null;
  const weeks = weekCount(plot.timeFrame);
  return { value: `${signed(best.text)} ${plot.unit}`, note: [`${weeks ? `${weeks} 周` : ""}肺活量变化`, placebo ? `安慰剂组 ${signed(placebo.text)}` : ""].filter(Boolean).join("，") };
}

/** 别名只留真正不同的写法，差大小写和剂型的不重复列。 */
export function otherSpellings(name: string, names: readonly string[]): string[] {
  return [...new Map([name, ...names].map((item) => [drugKey(item), item] as const).reverse()).entries()].reverse().filter(([key]) => key !== drugKey(name)).map(([, item]) => item);
}

export function buildDossier(input: {
  slug: string;
  key: string;
  company: string;
  drug: string;
  aliases: string[];
  studies: StudyRecord[];
  papers: PaperInfo[];
  brief: BriefInfo | null;
  origin: OriginInfo | null;
}): Dossier {
  const studies = [...input.studies].sort((a, b) => importance(b) - importance(a) || b.updated.localeCompare(a.updated));
  const lead = studies[0];
  const names = [...new Set([input.origin?.name, input.drug, ...input.aliases, ...(input.origin?.aliases ?? [])].filter((name): name is string => !!name))];
  const name = input.origin?.name || input.drug;
  const aliases = otherSpellings(name, names);
  const brief = input.brief;
  const facts: Dossier["facts"] = [];
  const chart = chartOf(lead);
  const effect = efficacy(chart) ?? (brief?.effect ? { value: proseZh(brief.effect), note: proseZh(brief.effectNote ?? "") } : null);
  if (effect?.value) facts.push({ label: "疗效", value: effect.value, note: effect.note });
  const problem = proseZh(brief?.problem ?? "");
  if (problem) facts.push({ label: "解决的问题", value: problem, note: proseZh(brief?.problemNote ?? "") });
  if (lead) {
    const head = [lead.allocation === "RANDOMIZED" ? "随机" : "", maskWord(lead.masking)].filter(Boolean).join("");
    const design = [head, phaseLabel(lead)].filter(Boolean).join(" ");
    const journal = journalName(input.papers.find((paper) => lead.pmids.includes(paper.pmid))?.journal || input.papers[0]?.journal || "");
    facts.push({ label: "证据", value: design || phaseLabel(lead), note: [lead.enrollment ? `${lead.enrollment} 人` : "", journal].filter(Boolean).join("，") });
  }
  const leadPmid = new Set(lead?.pmids ?? []);
  const cited = input.papers.find((paper) => leadPmid.has(paper.pmid) && paper.citations !== null) ?? input.papers.find((paper) => paper.citations !== null);
  if (cited?.citations !== null && cited?.citations !== undefined) {
    const other = input.papers.find((paper) => paper !== cited && (paper.citations ?? 0) > 0);
    facts.push({ label: "被引用", value: `${cited.citations.toLocaleString("zh-CN")} 次`, note: other?.citations ? `另一篇 ${other.citations.toLocaleString("zh-CN")} 次` : "" });
  }
  const what = proseZh(brief?.what ?? "") || null;
  const design = brief?.design.map((step) => proseZh(step)).filter(Boolean) ?? [];
  const innovation = proseZh(brief?.innovation ?? "") || null;
  const summary = proseZh(brief?.summary ?? "") || null;
  const trials = studies.map((study) => {
    const rows: Array<{ dt: string; dd: string }> = [];
    const designText = designLine(study);
    if (designText) rows.push({ dt: "设计", dd: designText });
    const zh = brief?.trial?.nctId === study.nctId ? brief.trial : null;
    const enrolled = [study.enrollment ? `${study.enrollment} 人` : "", zh?.inclusion.join("；") || criteriaZh(study.inclusion)].filter(Boolean).join("；");
    if (enrolled) rows.push({ dt: "入组", dd: enrolled });
    const excluded = zh?.exclusion.join("；") || criteriaZh(study.exclusion);
    if (excluded) rows.push({ dt: "排除", dd: excluded });
    const primary = zh?.primary.join("；") || primaryLine(study.primary);
    if (primary) rows.push({ dt: "主要终点", dd: primary });
    const secondary = zh?.secondary.join("；") || secondaryLine(study.secondary);
    if (secondary) rows.push({ dt: "次要终点", dd: secondary });
    const where = siteLine(study.sites);
    if (where) rows.push({ dt: "在哪做", dd: where });
    const authors = authorsOf(input.papers.filter((paper) => paper.pmid && study.pmids.includes(paper.pmid)));
    const officials = study.officials.filter((official) => isPerson(official.name)).map((official) => [official.name, official.affiliation].filter(Boolean).join("，")).filter(Boolean).join("；");
    rows.push({ dt: "负责人", dd: officials ? (authors ? `${officials}；${authors}` : officials) : (authors ? `登记里没写；${authors}` : "登记里没写") });
    return { nctId: study.nctId, heading: `${phaseLabel(study)} · ${statusLabel(study.status)}`, rows };
  });
  const weeks = chart ? weekCount(chart.timeFrame) : undefined;
  const chartTitle = chart?.fromLiters ? `${weeks ? `${weeks} 周后` : ""}肺活量变化（${chart.unit}）` : brief?.chart?.en === chart?.title ? brief?.chart?.zh : "";
  const ordered = chart ? [...chart.points].sort((a, b) => Number(/placebo|安慰剂/i.test(a.label)) - Number(/placebo|安慰剂/i.test(b.label)) || b.value - a.value) : [];
  const ranged = ordered.some((point) => point.low !== null && point.high !== null);
  // 图的标题翻不成中文就不画。分组名是整句英文的安全性也不写。
  const results = chart && chartTitle ? {
    caption: `${chartTitle}，圆点是登记里的数值${ranged ? "，横线是登记里的置信区间" : ""}`,
    unit: chart.unit,
    points: ordered.map((point) => ({ ...point, label: armLabel(point.label) })),
    aside: /^任一治疗期不良事件/.test(lead?.counts ?? "") && !/(?:[A-Za-z]{3,} ){4}/.test(lead!.counts) ? lead!.counts : "",
  } : null;
  const origin = originBlock(input.origin, input.papers);
  const trialPapers = new Set(studies.flatMap((study) => study.pmids));
  const figures = input.papers.flatMap((paper) => paper.figures.slice(0, trialPapers.has(paper.pmid) ? 2 : 1).map((figure) => {
    const zh = brief?.figures.find((item) => item.en === figure.caption)?.zh ?? "";
    const number = /\d+/.exec(figure.caption)?.[0] ?? "";
    const source = [journalName(paper.journal), paper.published.slice(0, 4)].filter(Boolean).join(" ");
    const label = /^graphical abstract$/i.test(figure.caption) ? "原文图形摘要" : `原文图 ${number}`;
    return { src: figure.url, caption: [zh, `${label}，${source}`].filter(Boolean).join("。"), results: trialPapers.has(paper.pmid) };
  })).slice(0, 4);
  const timeline: Array<{ date: string; label: string }> = [];
  if (input.origin?.patent?.date && monthOf(input.origin.patent.date)) timeline.push({ date: monthOf(input.origin.patent.date)!, label: "专利优先权日" });
  for (const event of input.origin?.history ?? []) timeline.push({ date: event.date, label: event.text });
  const started = new Set<string>();
  for (const study of [...studies].sort((a, b) => (a.start ?? "").localeCompare(b.start ?? ""))) {
    const start = monthOf(study.start);
    const label = `${phaseLabel(study)}试验${study.status === "NOT_YET_RECRUITING" && start ? plannedWord(start) : ""}开始`;
    if (start && phaseOf(study.phases) && !started.has(phaseLabel(study))) timeline.push({ date: start, label });
    started.add(phaseLabel(study));
  }
  for (const paper of input.papers) {
    const date = monthOf(paper.published);
    if (date) timeline.push({ date, label: `${journalName(paper.journal) || "论文"}发表` });
  }
  const seen = new Set<string>();
  const events = timeline.filter((event) => {
    const id = `${event.date}${event.label}`;
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  }).sort((a, b) => a.date.localeCompare(b.date));
  const links = [
    ...input.papers.map((paper) => ({
      href: paper.doi ? `https://doi.org/${paper.doi}` : (paper.pmid ? `https://pubmed.ncbi.nlm.nih.gov/${paper.pmid}` : ""),
      label: [journalName(paper.journal) ? `论文，${journalName(paper.journal)}` : "论文", monthOf(paper.published)].filter(Boolean).join("，"),
    })),
    ...studies.map((study) => ({ href: `https://clinicaltrials.gov/study/${study.nctId}`, label: `${phaseLabel(study)}试验登记 ${study.nctId}` })),
  ].filter((link) => link.href);
  const current = [...studies].sort((a, b) => phaseOf(b.phases) - phaseOf(a.phases) || b.updated.localeCompare(a.updated))[0];
  const phase = current ? `${phaseLabel(current)}${statusLabel(current.status)}` : "";
  const condition = input.origin?.brief?.indication || indicationOf(current ?? lead, brief);
  return {
    slug: input.slug,
    key: input.key,
    path: `/topics/${input.slug}/drugs/${input.key}`,
    company: input.company,
    name,
    aliases,
    kicker: [input.company, condition, phase].filter(Boolean).join(" · "),
    intro: proseZh(brief?.intro ?? "") || null,
    facts,
    what,
    design,
    innovation,
    trials,
    results,
    summary,
    origin,
    figures,
    timeline: events,
    scheme: trialScheme(lead, brief?.trial?.nctId === lead?.nctId ? brief?.trial?.primary[0] ?? "" : "", condition),
    links,
  };
}

function originBlock(origin: OriginInfo | null, papers: readonly PaperInfo[]): Dossier["origin"] {
  if (!origin) return null;
  const rows: Array<{ dt: string; text: string; href?: string }> = [];
  if (origin.from) rows.push({ dt: "来自", text: origin.from });
  if (origin.patent?.id || origin.patent?.applicant) rows.push({ dt: "专利", text: [origin.patent.id, origin.patent.applicant ? `申请人是${origin.patent.applicant}` : ""].filter(Boolean).join("，"), href: origin.patent.url });
  if (origin.inventors?.length) rows.push({ dt: "发明人", text: origin.inventors.join("、") });
  if (origin.scientists?.length) {
    rows.push({
      dt: "关键科学家",
      text: origin.scientists.map((scientist) => {
        // 来历里只有名字时，用这个药的论文里同名作者的数据。
        const author = papers.flatMap((paper) => paper.authors).find((item) => item.name.toLowerCase() === scientist.name.toLowerCase());
        const person = { name: scientist.name, citations: scientist.citations ?? author?.citations ?? undefined, hIndex: scientist.hIndex ?? author?.hIndex ?? undefined };
        const stats = [person.citations !== undefined ? `总被引 ${person.citations.toLocaleString("zh-CN")}` : "", person.hIndex !== undefined ? `h 指数 ${person.hIndex}` : ""].filter(Boolean).join("，");
        return stats ? `${person.name}（${stats}）` : person.name;
      }).join("、"),
    });
  }
  if (origin.basis) rows.push({ dt: "前人基础", text: origin.basis });
  if (!rows.length && !origin.kind) return null;
  return { title: origin.kind ? `来历：${origin.kind}` : "来历", rows };
}

export interface DrugCard {
  name: string;
  key: string;
  aliases: string[];
  phase: number;
  conditions: string[];
  nctId: string;
  updated: string;
  status: string;
  enrollment: number | null;
  phases: Array<{ phase: number; when: string; filled: boolean }>;
}

export function pipelineCard(name: string, key: string, studies: readonly StudyRecord[], aliases: string[] = []): DrugCard {
  const ranked = [...studies].sort((a, b) => phaseOf(b.phases) - phaseOf(a.phases) || b.updated.localeCompare(a.updated));
  const lead = ranked[0];
  const phase = ranked.reduce((best, study) => Math.max(best, phaseOf(study.phases)), 0);
  return {
    name,
    key,
    aliases,
    phase,
    conditions: (() => {
      const all = [...new Set(ranked.flatMap((study) => study.conditions))];
      const ill = all.filter((text) => !/healthy|健康/i.test(text));
      return (ill.length ? ill : all).slice(0, 3);
    })(),
    nctId: lead?.nctId ?? "",
    updated: ranked.map((study) => study.updated).filter(Boolean).sort().at(-1) ?? "",
    status: lead ? statusLabel(lead.status) : "",
    enrollment: lead?.enrollment ?? null,
    phases: [1, 2, 3].map((step) => ({ phase: step, when: phaseLine(ranked, step), filled: phase > 0 && step <= phase })),
  };
}
