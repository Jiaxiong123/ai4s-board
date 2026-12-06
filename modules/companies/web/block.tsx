import type { TopicSummary } from "@aihot/contracts/site";
import type { TopicPagePart } from "@aihot/web/modules";
import { Link } from "@aihot/web/lib/link";
import { monthDayTime } from "@aihot/web/lib/format";
import { L, useT } from "@aihot/web/lib/i18n";
import { LIST_LIMIT } from "../drugs.ts";
import { Milestones, type Milestone } from "./milestones.tsx";

interface PhaseMark { phase: number; when: string; filled: boolean }
interface Drug {
  name: string;
  key?: string;
  aliases?: string[];
  phase: number;
  conditions: string[];
  nctId: string;
  status?: string;
  enrollment?: number | null;
  phases?: PhaseMark[];
  intro?: string | null;
  href?: string;
}
interface Data {
  drugs: Drug[];
  trialCount: number;
  note: string | null;
  fetchedAt: string | null;
  milestones: Milestone[];
}

function read(data: unknown): Data {
  const row = data as Partial<Data> | null;
  return {
    drugs: Array.isArray(row?.drugs) ? row.drugs : [],
    trialCount: typeof row?.trialCount === "number" ? row.trialCount : 0,
    note: row?.note ?? null,
    fetchedAt: row?.fetchedAt ?? null,
    milestones: Array.isArray(row?.milestones) ? row.milestones : [],
  };
}

function Marks({ drug }: { drug: Drug }) {
  const t = useT();
  const phases = drug.phases?.length === 3 ? drug.phases : [1, 2, 3].map((step) => ({ phase: step, when: "", filled: drug.phase > 0 && step <= drug.phase }));
  return (
    <span className="mt-2 grid grid-cols-3 gap-2">
      {phases.map((step) => (
        <span key={step.phase} className="min-w-0">
          <span className={`block h-1.5 rounded-mark ${step.filled ? "bg-accent" : "bg-line"}`} />
          <span className="mt-1 block text-ui-caption text-ink-4">{t(`${step.phase} 期`, `Phase ${step.phase}`)}</span>
          {step.when ? <span className="mt-0.5 block break-words text-ui-caption text-ink-3">{step.when}</span> : null}
        </span>
      ))}
    </span>
  );
}

function DrugCard({ drug }: { drug: Drug }) {
  const t = useT();
  const href = drug.href || (drug.nctId ? `https://clinicaltrials.gov/study/${drug.nctId}` : "");
  const meta = [drug.status, drug.enrollment ? t(`${drug.enrollment} 人`, `${drug.enrollment} people`) : ""].filter(Boolean).join(" · ");
  const body = (
    <>
      <span className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <span className="min-w-0 break-words text-ui-label font-semibold text-ink">{drug.name}</span>
        {meta && <span className="shrink-0 text-ui-caption text-ink-4">{meta}</span>}
      </span>
      {!!drug.aliases?.length && <span className="mt-0.5 block break-words text-ui-caption text-ink-4">{drug.aliases.join(" · ")}</span>}
      {(drug.intro || drug.conditions.length > 0) && (
        <span className="mt-1 block break-words text-ui-caption text-ink-3">{drug.intro || drug.conditions.join(" · ")}</span>
      )}
      <Marks drug={drug} />
    </>
  );
  const className = "block min-w-0 py-3";
  if (href.startsWith("http")) return <a href={href} className={className}>{body}</a>;
  if (href) return <Link to={href} className={className}>{body}</Link>;
  return <div className={className}>{body}</div>;
}

function DrugList({ drugs }: { drugs: Drug[] }) {
  const t = useT();
  const shown = drugs.slice(0, LIST_LIMIT);
  const rest = drugs.slice(LIST_LIMIT);
  return (
    <div className="card divide-y divide-line overflow-hidden px-4 sm:px-5">
      {shown.map((drug) => <DrugCard key={drug.key || `${drug.nctId}-${drug.name}`} drug={drug} />)}
      {rest.length > 0 && (
        <details className="group">
          <summary className="cursor-pointer py-3 text-ui-label text-ink-3">{t(`其余 ${rest.length} 个`, `${rest.length} more`)}</summary>
          <div className="divide-y divide-line border-t border-line">
            {rest.map((drug) => <DrugCard key={drug.key || `${drug.nctId}-${drug.name}`} drug={drug} />)}
          </div>
        </details>
      )}
    </div>
  );
}

function Block({ data }: { data: unknown; topic: TopicSummary }) {
  const t = useT();
  const view = read(data);
  const updated = view.fetchedAt ? monthDayTime(view.fetchedAt) : "";
  return (
    <div className="min-w-0 space-y-6">
      {view.milestones.length > 0 && <Milestones items={view.milestones} />}
      {view.drugs.length > 0 && (
        <section className="min-w-0">
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-ui-body font-bold text-ink">{t("在研药物", "Pipeline")}</h2>
            <p className="text-ui-caption text-ink-4">
              {updated ? t(`ClinicalTrials.gov · ${updated} 更新`, `Updated ${updated}`) : "ClinicalTrials.gov"}
            </p>
          </div>
          {view.note && <p className="mb-2 text-ui-caption text-ink-3">{view.note}</p>}
          <DrugList drugs={view.drugs} />
        </section>
      )}
    </div>
  );
}

const part: TopicPagePart = {
  name: L("大事记", "Milestones"),
  shows: (data) => {
    const view = read(data);
    return view.drugs.length > 0 || view.milestones.length > 0;
  },
  Block,
  entries: (data) => {
    const view = read(data);
    return [
      ...view.milestones.map((item) => ({ title: item.title, href: item.url })),
      ...view.drugs.map((drug) => ({ title: drug.name, href: drug.href || `https://clinicaltrials.gov/study/${drug.nctId}` })),
    ];
  },
  news: (data) => read(data).milestones.slice(-2).map((item) => item.title),
};

export default part;
