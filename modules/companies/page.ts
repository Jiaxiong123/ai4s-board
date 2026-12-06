// 档案页只读已经存下的登记、论文和解读。
import { COMPANIES } from "@aihot/industry/companies";
import { sql } from "@aihot/backend/db";
import { proxiedImage } from "@aihot/backend/media/imgproxy";
import { originOf } from "./origins.ts";
import { catalystsOf, trialDates } from "./catalyst.ts";
import { beijingDate } from "@aihot/contracts/time";
import {
  buildDossier, type Arm, type BriefInfo, type Dossier, type Official, type OriginInfo, type Outcome, type PaperInfo, type Plot, type Site, type StudyRecord,
} from "./facts.ts";

export interface StudyRow {
  nct_id: string;
  drug_key: string;
  title: string;
  status: string;
  phases: string[];
  conditions: string[];
  start_date: string | null;
  start_type: string | null;
  end_date: string | null;
  end_type: string | null;
  enrollment: number | null;
  allocation: string | null;
  model: string | null;
  masking: string | null;
  arms: Arm[];
  inclusion: string;
  exclusion: string;
  primary_outcomes: Outcome[];
  secondary_outcomes: Outcome[];
  sites: Site[];
  officials: Official[];
  results: { plots?: Plot[]; counts?: string };
  related: { pmids?: string[] };
  content_hash: string;
  updated: string;
}

export function studyFromRow(row: StudyRow): StudyRecord {
  return {
    nctId: row.nct_id,
    lead: "",
    interventions: [],
    officialTitle: "",
    title: row.title,
    status: row.status,
    phases: row.phases ?? [],
    conditions: row.conditions ?? [],
    start: row.start_date,
    startType: row.start_type,
    end: row.end_date,
    endType: row.end_type,
    updated: row.updated ?? "",
    enrollment: row.enrollment,
    allocation: row.allocation,
    model: row.model,
    masking: row.masking,
    arms: row.arms ?? [],
    inclusion: row.inclusion ?? "",
    exclusion: row.exclusion ?? "",
    primary: row.primary_outcomes ?? [],
    secondary: row.secondary_outcomes ?? [],
    sites: row.sites ?? [],
    officials: row.officials ?? [],
    plots: row.results?.plots ?? [],
    counts: row.results?.counts ?? "",
    pmids: row.related?.pmids ?? [],
  };
}

/** 查证过的解读优先；没有才用模型写的。 */
function briefOf(value: Partial<BriefInfo> | undefined, origin: OriginInfo | null): BriefInfo {
  const empty: BriefInfo = { intro: "", problem: "", problemNote: "", what: "", design: [], innovation: "", summary: "", indications: [], trial: null, figures: [] };
  return { ...empty, ...value, ...origin?.brief };
}

interface PaperRow {
  title: string;
  journal: string;
  published: string;
  pmid: string;
  doi: string;
  citations: number | null;
  authors: PaperInfo["authors"];
  figures: PaperInfo["figures"];
}

export async function loadDossier(slug: string, key: string): Promise<Dossier | null> {
  const company = COMPANIES.find((item) => item.id === slug);
  if (!company) return null;
  const studies = await sql<StudyRow[]>`
    SELECT nct_id, drug_key, title, status, phases, conditions, start_date, start_type, end_date, end_type,
      enrollment, allocation, model, masking, arms, inclusion, exclusion, primary_outcomes, secondary_outcomes,
      sites, officials, results, related, content_hash, updated
    FROM company_studies WHERE slug = ${slug} AND drug_key = ${key}`;
  if (!studies.length) return null;
  const papers = await sql<PaperRow[]>`
    SELECT title, journal, published, pmid, doi, citations, authors, figures
    FROM company_papers WHERE slug = ${slug} AND drug_key = ${key}
    ORDER BY citations DESC NULLS LAST, published DESC`;
  const [brief] = await sql<{ sections: BriefInfo }[]>`SELECT sections FROM company_briefs WHERE slug = ${slug} AND drug_key = ${key}`;
  const [pipe] = await sql<{ drugs: Array<{ name?: string; key?: string; aliases?: string[] }> }[]>`SELECT drugs FROM company_pipeline WHERE slug = ${slug}`;
  const card = pipe?.drugs?.find((drug) => drug.key === key);
  const origin = originOf(slug, key);
  const dossier = buildDossier({
    slug,
    key,
    company: company.name,
    drug: card?.name || studies[0]!.title,
    aliases: card?.aliases ?? [],
    studies: studies.map(studyFromRow),
    papers: papers.map((paper) => ({ ...paper, authors: paper.authors ?? [], figures: paper.figures ?? [] })),
    brief: briefOf(brief?.sections, origin),
    origin,
  });
  dossier.figures = dossier.figures.flatMap((figure) => {
    try {
      const src = proxiedImage(figure.src, "reading");
      return src ? [{ ...figure, src }] : [];
    } catch {
      return [];
    }
  });
  dossier.ahead = catalystsOf(await trialDates(slug, key), beijingDate(new Date()));
  return dossier;
}
