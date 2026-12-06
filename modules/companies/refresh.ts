// 每天抓公司牵头的试验。登记原文没变就不重写。页面只读库。
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { setTimeout } from "node:timers/promises";
import { REPO_ROOT } from "@aihot/backend/config";
import { sql } from "@aihot/backend/db";
import { guardedFetch } from "@aihot/backend/lib/http-fetch";
import { sha256 } from "@aihot/backend/lib/ids";
import type { Company } from "@aihot/industry/companies";
import { beijingDate } from "@aihot/contracts/time";
import { EXTRA_QUERIES, LIST_LIMIT, leadMatches, sponsorQuery } from "./drugs.ts";
import {
  aboutDrug, approvedNames, fdaMatches, fdaName, figuresFromXml, groupStudies, listable, matchesApproved, parseStudy, pipelineCard,
  type DatedTrial, type DrugGroup, type PaperInfo, type StudyRecord,
} from "./facts.ts";
import { originOf } from "./origins.ts";
import { studyFromRow, type StudyRow } from "./page.ts";

const CT = "https://clinicaltrials.gov/api/v2/studies";
const HEADERS = { "user-agent": "ai4s-board/1.0", accept: "application/json" };
const PAUSE_MS = 180;
/** 论文一周查一次就够。 */
const PAPERS_FRESH_MS = 6.5 * 24 * 3600_000;
/** 名单只要这些字段；完整登记只给在研的药补。 */
const LIST_FIELDS = "NCTId|BriefTitle|OfficialTitle|OverallStatus|StartDate|PrimaryCompletionDate|PrimaryCompletionDateType|CompletionDate|CompletionDateType|LastUpdatePostDate|LeadSponsorName|Condition|Phase|EnrollmentCount|InterventionType|InterventionName|InterventionOtherName";
const PMC_FILES = "https://pmc-oa-opendata.s3.amazonaws.com";
const blockedHosts = new Set<string>();

type Got = { ok: true; body: unknown } | { ok: false; status: number | "blocked" | "error" };

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function str(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return "";
}

export async function fetchJson(url: string, maxBytes = 6_000_000): Promise<Got> {
  let host = "";
  try {
    host = new URL(url).host;
  } catch {
    return { ok: false, status: "error" };
  }
  if (blockedHosts.has(host)) return { ok: false, status: "blocked" };
  await setTimeout(PAUSE_MS);
  try {
    const res = await guardedFetch(url, { headers: HEADERS, timeoutMs: 45_000, maxBytes });
    if (res.status === 403 || res.status === 412) {
      blockedHosts.add(host);
      return { ok: false, status: "blocked" };
    }
    if (res.status !== 200) return { ok: false, status: res.status };
    const text = res.text().trim();
    if (!text.startsWith("{") && !text.startsWith("[")) {
      blockedHosts.add(host);
      return { ok: false, status: "blocked" };
    }
    return { ok: true, body: JSON.parse(text) as unknown };
  } catch {
    return { ok: false, status: "error" };
  }
}

function area(field: string, value: string): string {
  const safe = value.replace(/"/g, "");
  const token = /[^A-Za-z0-9]/.test(safe) ? `"${safe}"` : safe;
  return `AREA[${field}]${token}`;
}

interface CtPage { studies?: unknown[]; nextPageToken?: string }

/** complete：所有页都读完了。翻到页数上限还有下一页，就是不完整的，不能拿来判断谁消失了。 */
async function ctPages(query: Record<string, string>, pages: number): Promise<{ studies: unknown[]; complete: boolean } | "fail"> {
  const studies: unknown[] = [];
  let token: string | undefined;
  for (let i = 0; i < pages; i++) {
    const params = new URLSearchParams({ ...query, ...(token ? { pageToken: token } : {}) });
    let got = await fetchJson(`${CT}?${params}`, 40_000_000);
    if (!got.ok && got.status === "error") got = await fetchJson(`${CT}?${params}`, 40_000_000);
    if (!got.ok) return "fail";
    const page = got.body as CtPage;
    studies.push(...(page.studies ?? []));
    token = page.nextPageToken;
    if (!token) break;
  }
  return { studies, complete: !token };
}

function leadStudies(raws: readonly unknown[], company: Company): StudyRecord[] {
  const phrases = [...company.orgNames, ...company.aliases];
  const out: StudyRecord[] = [];
  const seen = new Set<string>();
  for (const raw of raws) {
    const study = parseStudy(raw);
    if (!study || seen.has(study.nctId) || !leadMatches(company.id, study.lead, phrases)) continue;
    seen.add(study.nctId);
    out.push(study);
  }
  return out;
}

function dated(study: StudyRecord): DatedTrial {
  return { phases: study.phases, status: study.status, updated: study.updated, start: study.start, end: study.end, endType: study.endType };
}

function cnApproved(company: Company): string[] {
  if (company.region !== "cn") return [];
  const dir = path.join(REPO_ROOT, "industry/milestones");
  const names: string[] = [];
  for (const file of readdirSync(dir)) {
    if (!/^cn-.*\.json$/.test(file)) continue;
    const data = JSON.parse(readFileSync(path.join(dir, file), "utf8")) as Record<string, { kind?: string; title?: string; en?: string[] }[]>;
    names.push(...approvedNames(data[company.id] ?? []));
  }
  return names;
}

/** 一次查一批名字，返回 openFDA 里已批准的成分名和商品名。查不到是 404；别的错误返回空，调用方就保留旧名单。 */
async function fdaTerms(names: readonly string[]): Promise<string[] | null> {
  const terms: string[] = [];
  for (let i = 0; i < names.length; i += 25) {
    const list = names.slice(i, i + 25).map((name) => `"${name}"`).join(" ");
    for (const field of ["products.active_ingredients.name", "products.brand_name"]) {
      const params = new URLSearchParams({ search: `${field}:(${list}) AND submissions.submission_status:AP`, count: `${field}.exact`, limit: "1000" });
      const got = await fetchJson(`https://api.fda.gov/drug/drugsfda.json?${params}`);
      if (!got.ok && got.status !== 404) return null;
      const rows = got.ok ? record(got.body).results : null;
      for (const row of Array.isArray(rows) ? rows : []) terms.push(str(record(row).term));
    }
  }
  return terms.filter(Boolean);
}

async function savedRows(slug: string): Promise<StudyRow[]> {
  return sql<StudyRow[]>`SELECT nct_id, drug_key, title, status, phases, conditions, start_date, start_type, end_date, end_type,
    enrollment, allocation, model, masking, arms, inclusion, exclusion, primary_outcomes, secondary_outcomes,
    sites, officials, results, related, content_hash, updated
    FROM company_studies WHERE slug = ${slug}`;
}

async function saveStudy(slug: string, key: string, study: StudyRecord, raw: unknown, hash: string) {
  const results = { plots: study.plots, counts: study.counts };
  const related = { pmids: study.pmids };
  await sql`INSERT INTO company_studies (
      nct_id, slug, drug_key, title, status, phases, conditions, start_date, start_type, end_date, end_type,
      enrollment, allocation, model, masking, arms, inclusion, exclusion, primary_outcomes, secondary_outcomes,
      sites, officials, results, related, raw, content_hash, updated, fetched_at
    ) VALUES (
      ${study.nctId}, ${slug}, ${key}, ${study.title}, ${study.status}, ${sql.json(study.phases)}, ${sql.json(study.conditions)},
      ${study.start}, ${study.startType}, ${study.end}, ${study.endType}, ${study.enrollment}, ${study.allocation}, ${study.model},
      ${study.masking}, ${sql.json(study.arms as never)}, ${study.inclusion}, ${study.exclusion}, ${sql.json(study.primary as never)}, ${sql.json(study.secondary as never)},
      ${sql.json(study.sites as never)}, ${sql.json(study.officials as never)}, ${sql.json(results as never)}, ${sql.json(related)}, ${sql.json(raw as never)}, ${hash}, ${study.updated}, now()
    ) ON CONFLICT (nct_id) DO UPDATE SET
      slug = EXCLUDED.slug, drug_key = EXCLUDED.drug_key, title = EXCLUDED.title, status = EXCLUDED.status,
      phases = EXCLUDED.phases, conditions = EXCLUDED.conditions, start_date = EXCLUDED.start_date, start_type = EXCLUDED.start_type,
      end_date = EXCLUDED.end_date, end_type = EXCLUDED.end_type, enrollment = EXCLUDED.enrollment, allocation = EXCLUDED.allocation,
      model = EXCLUDED.model, masking = EXCLUDED.masking, arms = EXCLUDED.arms, inclusion = EXCLUDED.inclusion, exclusion = EXCLUDED.exclusion,
      primary_outcomes = EXCLUDED.primary_outcomes, secondary_outcomes = EXCLUDED.secondary_outcomes, sites = EXCLUDED.sites,
      officials = EXCLUDED.officials, results = EXCLUDED.results, related = EXCLUDED.related, raw = EXCLUDED.raw,
      content_hash = EXCLUDED.content_hash, updated = EXCLUDED.updated, fetched_at = now()`;
}

/** 中文解读不删：重写要花模型额度，留着不显示也没坏处，药回来了还能用。 */
async function clearCompany(slug: string) {
  await sql`DELETE FROM company_studies WHERE slug = ${slug}`;
  await sql`DELETE FROM company_papers WHERE slug = ${slug}`;
  await sql`DELETE FROM company_pipeline WHERE slug = ${slug}`;
}

interface PaperDraft {
  paper_id: string;
  title: string;
  journal: string;
  published: string;
  pmid: string;
  doi: string;
  abstract: string;
  open_access: boolean;
  figures: PaperInfo["figures"];
  passages: string;
  citations: number | null;
  authors: PaperInfo["authors"];
}

function journalOf(row: Record<string, unknown>): string {
  const journal = record(record(row.journalInfo).journal);
  return str(journal.title) || str(journal.medlineAbbreviation) || str(row.journalTitle);
}

async function searchPapers(query: string): Promise<Record<string, unknown>[] | null> {
  const params = new URLSearchParams({ query, format: "json", resultType: "core", pageSize: "25", sort: "CITED desc" });
  const got = await fetchJson(`https://www.ebi.ac.uk/europepmc/webservices/rest/search?${params}`, 4_000_000);
  if (!got.ok) return null;
  const list = record(record(got.body).resultList).result;
  return Array.isArray(list) ? list.map(record) : [];
}

/** 登记里列出的论文排最前，其次题目写到这个药的，再按被引次数。综述只是顺带提到，不要。 */
export function rankPapers(rows: readonly Record<string, unknown>[], seeds: readonly string[], names: readonly string[]): Record<string, unknown>[] {
  const weight = (row: Record<string, unknown>) => (seeds.includes(str(row.pmid)) ? 2 : 0) + (aboutDrug(str(row.title), "", names) ? 1 : 0);
  return rows
    .filter((row) => !/review|comment|editorial|news/i.test(JSON.stringify(record(row.pubTypeList).pubType ?? "")))
    .filter((row) => !/guidelines?\b/i.test(str(row.title)))
    .filter((row) => seeds.includes(str(row.pmid)) || aboutDrug(str(row.title), str(row.abstractText), names))
    .sort((a, b) => weight(b) - weight(a) || Number(b.citedByCount ?? 0) - Number(a.citedByCount ?? 0));
}

async function papersFor(slug: string, group: DrugGroup, studies: readonly StudyRecord[]): Promise<PaperDraft[] | "keep"> {
  const origin = originOf(slug, group.key);
  const names = [...new Set([group.name, ...group.aliases, origin?.name, ...(origin?.aliases ?? [])].filter((name): name is string => !!name && name.length >= 4 && /[A-Za-z]{2,}/.test(name)))];
  const [existing] = await sql<{ at: Date | null }[]>`SELECT max(fetched_at) AS at FROM company_papers WHERE slug = ${slug} AND drug_key = ${group.key}`;
  if (existing?.at && Date.now() - existing.at.getTime() < PAPERS_FRESH_MS) return "keep";
  const seeds = [...new Set(studies.flatMap((study) => study.pmids))].slice(0, 12);
  const query = [
    ...seeds.map((pmid) => `(EXT_ID:${pmid} AND SRC:MED)`),
    ...studies.slice(0, 12).map((study) => `"${study.nctId}"`),
    ...names.slice(0, 5).flatMap((name) => { const term = name.replace(/"/g, ""); return [`TITLE:"${term}"`, `ABSTRACT:"${term}"`]; }),
  ].join(" OR ");
  const rows = await searchPapers(query);
  if (!rows) return "keep";
  const picked = rankPapers(rows, seeds, names).slice(0, 4);
  const drafts: PaperDraft[] = [];
  for (const row of picked) {
    const pmid = str(row.pmid);
    const doi = str(row.doi);
    const title = str(row.title).replace(/<[^>]+>/g, "");
    if (!title) continue;
    const open = str(row.isOpenAccess) === "Y";
    const pmcid = str(row.pmcid);
    const journal = journalOf(row);
    const text = open && pmcid.startsWith("PMC") ? await readXml(pmcid, journal || "Europe PMC", names, doi) : { figures: [], passages: "" };
    if (!text.figures.length && doi) text.figures = await publisherFigures(doi, journal || "");
    const known = await openAlex(doi);
    drafts.push({
      paper_id: pmid || (doi ? `doi:${doi}` : sha256(title).slice(0, 20)),
      title,
      journal,
      published: str(row.firstPublicationDate) || str(row.pubYear),
      pmid,
      doi,
      abstract: str(row.abstractText).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 4000),
      open_access: open,
      figures: text.figures,
      passages: text.passages,
      citations: known?.citations ?? (typeof row.citedByCount === "number" ? row.citedByCount : null),
      authors: known?.authors ?? [],
    });
  }
  return drafts;
}

/** 论文的被引次数和通讯作者，以及作者的总被引和 h 指数。按单篇、单人查是免费的，批量查才占每天的额度。 */
async function openAlex(doi: string): Promise<{ citations: number | null; authors: PaperInfo["authors"] } | null> {
  if (!doi) return null;
  const work = await fetchJson(`https://api.openalex.org/works/doi:${encodeURIComponent(doi)}?select=cited_by_count,authorships`, 4_000_000);
  if (!work.ok) return null;
  const body = record(work.body);
  const authorships = Array.isArray(body.authorships) ? body.authorships.map(record) : [];
  const authors: PaperInfo["authors"] = [];
  for (const item of authorships.filter((author) => author.is_corresponding).slice(0, 2)) {
    const person = record(item.author);
    const id = str(person.id).split("/").pop() ?? "";
    const found = /^A\d+$/.test(id) ? await fetchJson(`https://api.openalex.org/authors/${id}?select=cited_by_count,summary_stats`) : null;
    const stats = found?.ok ? record(found.body) : {};
    const hIndex = record(stats.summary_stats).h_index;
    const name = str(person.display_name);
    if (name) authors.push({
      name,
      corresponding: true,
      position: str(item.author_position),
      institution: str(record((Array.isArray(item.institutions) ? item.institutions : [])[0]).display_name),
      citations: typeof stats.cited_by_count === "number" ? stats.cited_by_count : null,
      hIndex: typeof hIndex === "number" ? hIndex : null,
    });
  }
  return { citations: typeof body.cited_by_count === "number" ? body.cited_by_count : null, authors };
}

/** PMC 开放获取归档里这篇论文的图片，按文件名（去掉扩展名）对应地址。 */
async function pmcImages(pmcid: string): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  await setTimeout(PAUSE_MS);
  const res = await guardedFetch(`${PMC_FILES}/?${new URLSearchParams({ "list-type": "2", prefix: `${pmcid}.` })}`, { headers: { "user-agent": "ai4s-board/1.0" }, timeoutMs: 20_000, maxBytes: 2_000_000 });
  if (res.status !== 200) return out;
  for (const match of res.text().matchAll(/<Key>([^<]+\.(?:jpe?g|png|gif))<\/Key>/gi)) {
    out.set(match[1]!.split("/").pop()!.replace(/\.\w+$/, ""), `${PMC_FILES}/${match[1]}`);
  }
  return out;
}

/** Springer Nature 系（Nature、Springer、BMC）的原图放在出版社公开的图片服务器上，文件名和正文 XML 里一样。 */
/** Nature、Springer、BMC 的图 1：出版社公开的图片服务器，按 DOI 拼地址。 */
export function natureFigureUrl(doi: string): string | null {
  const match = /^10\.1038\/s(\d{5})-(\d{3})-(\d{4,6})-[0-9a-z]$/i.exec(doi.trim());
  if (!match) return null;
  const name = `${match[1]}_2${match[2]}_${Number(match[3])}_Fig1_HTML`;
  return `https://media.springernature.com/lw685/springer-static/image/art%3A${encodeURIComponent(doi.trim())}/MediaObjects/${name}.png`;
}

/** 出版社公开的图片服务器上可能有图 1 的 DOI。 */
export const hasPublisherFigures = (doi: string) => !!natureFigureUrl(doi) || /^10\.1016\//i.test(doi.trim());

async function opens(url: string): Promise<boolean> {
  try {
    const res = await guardedFetch(url, { headers: { "user-agent": "ai4s-board/1.0" }, timeoutMs: 20_000, maxBytes: 8_000_000 });
    return res.status === 200 && /^image\//.test(res.headers.get("content-type") ?? "image/");
  } catch {
    return false;
  }
}

/** Crossref 的 alternative-id 里 Elsevier 的 PII，统一成没有标点的大写：「S0140-6736(25)02464-X」→「S014067362502464X」。 */
export function piiOf(ids: unknown): string | null {
  const pii = (Array.isArray(ids) ? ids.map(String) : []).find((id) => /^S[0-9X()-]{15,22}$/i.test(id));
  return pii ? pii.replace(/[()-]/g, "").toUpperCase() : null;
}

/** PMC 里没有原图的论文（多半不是开放获取），去出版社公开的图片服务器找图 1，打得开才用：
 * Nature 系按 DOI 拼地址；Elsevier（Cell、Lancet、Neuron 等）先问 Crossref 要 PII，再取图 1 和图形摘要。
 * Science、NEJM、ACS、Wiley 的网站拦自动访问（403），不取。 */
export async function publisherFigures(doi: string, source: string): Promise<PaperInfo["figures"]> {
  const nature = natureFigureUrl(doi);
  if (nature) return (await opens(nature)) ? [{ url: nature, caption: "Fig. 1", source }] : [];
  if (!/^10\.1016\//i.test(doi)) return [];
  const work = await fetchJson(`https://api.crossref.org/works/${encodeURIComponent(doi.trim())}`, 2_000_000);
  const pii = piiOf(work.ok ? record(record(work.body).message)["alternative-id"] : undefined);
  if (!pii) return [];
  const base = `https://ars.els-cdn.com/content/image/1-s2.0-${pii}`;
  const out: PaperInfo["figures"] = [];
  if (await opens(`${base}-gr1.jpg`)) out.push({ url: `${base}-gr1.jpg`, caption: "Fig. 1", source });
  for (const suffix of ["fx1", "ga1"]) {
    if (await opens(`${base}-${suffix}.jpg`)) { out.push({ url: `${base}-${suffix}.jpg`, caption: "Graphical abstract", source }); break; }
  }
  return out;
}

export function publisherImages(xml: string, doi: string, images: Map<string, string>): Map<string, string> {
  if (!/^10\.(?:1038|1007|1186)\//.test(doi)) return images;
  for (const match of xml.matchAll(/<graphic\b[^>]*\b(?:xlink:)?href=["']([^"']+)["']/gi)) {
    const name = match[1]!.split("/").pop()!.replace(/\.(?:jpe?g|png|gif|tiff?)$/i, "");
    if (!images.has(name) && /_Fig\d+_HTML$/.test(name)) {
      images.set(name, `https://media.springernature.com/lw685/springer-static/image/art%3A${encodeURIComponent(doi)}/MediaObjects/${name}.png`);
    }
  }
  return images;
}

export async function readXml(pmcid: string, source: string, names: readonly string[], doi = ""): Promise<{ figures: PaperInfo["figures"]; passages: string }> {
  const empty = { figures: [], passages: "" };
  const url = `https://www.ebi.ac.uk/europepmc/webservices/rest/${pmcid}/fullTextXML`;
  let host = "";
  try {
    host = new URL(url).host;
  } catch {
    return empty;
  }
  if (blockedHosts.has(host)) return empty;
  await setTimeout(PAUSE_MS);
  try {
    const res = await guardedFetch(url, { headers: { ...HEADERS, accept: "application/xml" }, timeoutMs: 20_000, maxBytes: 3_000_000 });
    if (res.status === 403 || res.status === 412) {
      blockedHosts.add(host);
      return empty;
    }
    if (res.status !== 200) return empty;
    const xml = res.text();
    const chunks: string[] = [];
    for (const para of xml.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)) {
      const text = (para[1] ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
      if (text && names.some((name) => name.length >= 4 && text.toLowerCase().includes(name.toLowerCase()))) chunks.push(text);
      if (chunks.join("\n").length >= 4000) break;
    }
    return { figures: figuresFromXml(xml, publisherImages(xml, doi, await pmcImages(pmcid)), source), passages: chunks.join("\n").slice(0, 4000) };
  } catch {
    return empty;
  }
}

async function savePapers(slug: string, key: string, papers: PaperDraft[]) {
  await sql.begin(async (tx) => {
    await tx`DELETE FROM company_papers WHERE slug = ${slug} AND drug_key = ${key}`;
    for (const paper of papers) {
      await tx`INSERT INTO company_papers (
          slug, drug_key, paper_id, title, journal, published, pmid, doi, abstract, open_access, figures, passages, citations, authors, fetched_at
        ) VALUES (
          ${slug}, ${key}, ${paper.paper_id}, ${paper.title}, ${paper.journal}, ${paper.published}, ${paper.pmid}, ${paper.doi},
          ${paper.abstract}, ${paper.open_access}, ${sql.json(paper.figures)}, ${paper.passages}, ${paper.citations}, ${sql.json(paper.authors)}, now()
        )`;
    }
  });
}

async function refreshOne(company: Company, today: string): Promise<"ok" | "skip"> {
  const token = sponsorQuery(company.id, company.orgNames.find((name) => /[A-Za-z]{4,}/.test(name)) ?? company.en);
  const raws: unknown[] = [];
  let complete = true;
  for (const name of [token, ...(EXTRA_QUERIES[company.id] ?? [])]) {
    const listed = await ctPages({
      "filter.advanced": `${area("LeadSponsorName", name)} AND AREA[StudyType]INTERVENTIONAL AND (AREA[InterventionType]DRUG OR AREA[InterventionType]BIOLOGICAL)`,
      fields: LIST_FIELDS,
      pageSize: "1000",
    }, 8);
    if (listed === "fail") return "skip";
    raws.push(...listed.studies);
    complete &&= listed.complete;
  }
  const trials = leadStudies(raws, company);
  // 一个试验都没拿到，多半是上游出了问题或查询对不上，不是这家公司真的没有在研药：先不动库里的数据。
  if (!trials.length) return "skip";
  const approved = cnApproved(company);
  const closed = (key: string) => { const origin = originOf(company.id, key); return !!(origin?.approved || origin?.skip); };
  const open = groupStudies(trials).filter((group) => listable(group.studies.map(dated), today, closed(group.key) || matchesApproved(group.name, [...group.aliases], approved)));
  const marketed = await fdaTerms([...new Set(open.flatMap((group) => [group.name, ...group.aliases]).map(fdaName).filter((name): name is string => !!name))]);
  if (!marketed) return "skip";
  const kept = open.filter((group) => ![group.name, ...group.aliases].some((name) => fdaMatches(name, marketed)));
  if (!kept.length) {
    if (complete) await clearCompany(company.id);
    return complete ? "ok" : "skip";
  }
  const saved = new Map((await savedRows(company.id)).map((row) => [row.nct_id, row]));
  const keyOf = new Map(kept.flatMap((group) => group.studies.map((study) => [study.nctId, group.key] as const)));
  const stale = [...keyOf.keys()].filter((id) => saved.get(id)?.updated !== trials.find((study) => study.nctId === id)?.updated);
  for (let i = 0; i < stale.length; i += 20) {
    const full = await ctPages({ "filter.ids": stale.slice(i, i + 20).join(","), pageSize: "20" }, 1);
    if (full === "fail") return "skip";
    for (const raw of full.studies) {
      const study = parseStudy(raw);
      if (study) await saveStudy(company.id, keyOf.get(study.nctId) ?? "", study, raw, sha256(JSON.stringify(raw)));
    }
  }
  for (const [id, key] of keyOf) {
    if (saved.has(id) && saved.get(id)!.drug_key !== key) await sql`UPDATE company_studies SET drug_key = ${key} WHERE nct_id = ${id} AND slug = ${company.id}`;
  }
  const stored = new Map((await savedRows(company.id)).map((row) => [row.nct_id, studyFromRow(row)]));
  const cards = kept.map((group) => ({
    group,
    card: pipelineCard(group.name, group.key, group.studies.filter((study) => keyOf.get(study.nctId) === group.key).flatMap((study) => stored.get(study.nctId) ?? []), [...group.aliases].filter((alias) => alias !== group.name)),
  })).filter(({ card }) => card.nctId)
    .sort((a, b) => b.card.phase - a.card.phase || b.card.updated.localeCompare(a.card.updated) || a.card.name.localeCompare(b.card.name));
  const extra = cards.length - LIST_LIMIT;
  const note = extra > 0 ? `按最高期别和最近更新排列，先显示 ${LIST_LIMIT} 个，其余 ${extra} 个可展开` : null;
  const ids = [...keyOf.keys()];
  const keys = cards.map(({ card }) => card.key);
  await sql.begin(async (tx) => {
    // 列表没读全时，没读到的试验不一定消失了：只增改，不删。
    if (complete) {
      await tx`DELETE FROM company_studies WHERE slug = ${company.id} AND nct_id <> ALL(${ids}::text[])`;
      await tx`DELETE FROM company_papers WHERE slug = ${company.id} AND drug_key <> ALL(${keys}::text[])`;
    }
    await tx`INSERT INTO company_pipeline (slug, drugs, trial_count, note, fetched_at)
      VALUES (${company.id}, ${sql.json(cards.map(({ card }) => card) as never)}, ${trials.length}, ${note}, now())
      ON CONFLICT (slug) DO UPDATE SET drugs = EXCLUDED.drugs, trial_count = EXCLUDED.trial_count, note = EXCLUDED.note, fetched_at = now()`;
  });
  // 论文和中文解读只给先显示的这些药。
  for (const { group } of cards.slice(0, LIST_LIMIT)) {
    const papers = await papersFor(company.id, group, group.studies.flatMap((study) => stored.get(study.nctId) ?? []));
    if (papers !== "keep") await savePapers(company.id, group.key, papers);
  }
  return "ok";
}

export async function refreshPipelines(companies: readonly Company[]): Promise<{ ok: string[]; skipped: string[] }> {
  const today = beijingDate(new Date());
  const ok: string[] = [];
  const skipped: string[] = [];
  blockedHosts.clear();
  const queue = [...companies];
  await Promise.all([1, 2, 3].map(async () => {
    for (let company = queue.shift(); company; company = queue.shift()) {
      try {
        const result = await refreshOne(company, today);
        (result === "ok" ? ok : skipped).push(company.id);
      } catch (error) {
        console.error(`pipeline ${company.id}`, error);
        skipped.push(company.id);
      }
    }
  }));
  return { ok, skipped };
}
