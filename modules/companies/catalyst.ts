// 药的下一个看点：从试验登记里看主要结果什么时候出、出了没有。登记里的日期是药企自己估的，常常推迟。
import { sql } from "@aihot/backend/db";
import { phaseOf } from "./drugs.ts";

export interface TrialDate {
  nctId: string;
  phases: string[];
  acronym: string;
  status: string;
  /** 主要结果的数据收集完成日（primary completion），不是整个试验结束。 */
  primary: string | null;
  primaryType: string | null;
  hasResults: boolean;
  /** 登记里挂了论文。 */
  published: boolean;
}

/** awaiting：数据收完了，登记里还没有结果；overdue：过了原定日期，登记还写着「预计」；upcoming：还没到。 */
export type CatalystKind = "awaiting" | "overdue" | "upcoming";
export interface Catalyst { date: string; kind: CatalystKind; phase: number; label: string; note: string; nctId: string }

const RUNNING = new Set(["RECRUITING", "ACTIVE_NOT_RECRUITING", "ENROLLING_BY_INVITATION", "NOT_YET_RECRUITING"]);
const NOTE: Record<CatalystKind, string> = {
  // 只看得到登记：结果可能已经在发布会或学术会上讲过，所以只说「登记里还没有」。
  awaiting: "数据已收完，登记里还没有结果",
  overdue: "过了原定日期，登记还写着预计",
  upcoming: "预计出主要结果",
};

function monthsBetween(from: string, to: string): number {
  return (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + Number(to.slice(5, 7)) - Number(from.slice(5, 7));
}

/** 期别高的在前，同一期按日子先后。收完数据一年半还没公布、过期一年还没更新的，多半是登记没人管，不算。 */
export function catalystsOf(trials: readonly TrialDate[], today: string): Catalyst[] {
  const month = today.slice(0, 7);
  return trials.flatMap((trial): Catalyst[] => {
    const date = trial.primary?.slice(0, 7);
    const phase = phaseOf(trial.phases);
    if (!date || !/^\d{4}-\d{2}$/.test(date) || !phase) return [];
    const ago = monthsBetween(date, month);
    let kind: CatalystKind;
    if (trial.primaryType === "ACTUAL") {
      if (trial.hasResults || trial.published || ago < 0 || ago > 18 || !(trial.status === "COMPLETED" || RUNNING.has(trial.status))) return [];
      kind = "awaiting";
    } else {
      if (!RUNNING.has(trial.status)) return [];
      if (ago <= 0) kind = "upcoming";
      else if (ago <= 12) kind = "overdue";
      else return [];
    }
    return [{ date, kind, phase, label: `${phase} 期${trial.acronym ? ` ${trial.acronym}` : ""}`, note: NOTE[kind], nctId: trial.nctId }];
  }).sort((a, b) => b.phase - a.phase || a.date.localeCompare(b.date));
}

// shortcut: 每次读档案都从登记原文（raw）里取三个字段，raw 整块要解开；药多了或访问多了，就在抓取时把这几个字段存成列。
export async function trialDates(slug: string, key: string): Promise<TrialDate[]> {
  const rows = await sql<Array<{ nct_id: string; phases: string[]; status: string; acronym: string | null; primary_date: string | null; primary_type: string | null; has_results: boolean; published: boolean }>>`
    SELECT nct_id, phases, status,
      raw->'protocolSection'->'identificationModule'->>'acronym' AS acronym,
      raw->'protocolSection'->'statusModule'->'primaryCompletionDateStruct'->>'date' AS primary_date,
      raw->'protocolSection'->'statusModule'->'primaryCompletionDateStruct'->>'type' AS primary_type,
      coalesce((raw->>'hasResults')::boolean, false) AS has_results,
      jsonb_array_length(coalesce(related->'pmids', '[]'::jsonb)) > 0 AS published
    FROM company_studies WHERE slug = ${slug} AND drug_key = ${key}`;
  return rows.map((row) => ({
    nctId: row.nct_id,
    phases: row.phases ?? [],
    acronym: row.acronym ?? "",
    status: row.status,
    primary: row.primary_date,
    primaryType: row.primary_type,
    hasResults: row.has_results,
    published: row.published,
  }));
}
