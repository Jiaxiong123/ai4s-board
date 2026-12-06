import type { DossierHit } from "@aihot/companies/find";
import { IntentLink } from "../../components/ui/IntentLink";
import { useT } from "../../lib/i18n";

/** 搜索结果页最上面：名字对得上的药、模型、论文档案，最多 5 条。 */
export function Dossiers({ hits }: { hits: DossierHit[] }) {
  const t = useT();
  if (!hits.length) return null;
  const kind = { drug: t("药物", "Drug"), model: t("模型", "Model"), paper: t("论文", "Paper") };
  return (
    <section aria-label={t("档案", "Dossiers")} className="mb-5">
      <h2 className="mb-2 px-1 text-ui-body font-semibold text-ink">{t("档案", "Dossiers")}</h2>
      <ol className="card divide-y divide-line-soft overflow-hidden">
        {hits.map((hit) => (
          <li key={hit.href} className="group relative grid grid-cols-[3rem_minmax(0,1fr)] items-baseline gap-x-3 px-4 py-3 transition-colors hover:bg-bg-sunk/70 sm:px-5 dark:hover:bg-bg-muted/40">
            <span className="text-ui-caption font-medium text-ink-4">{kind[hit.kind]}</span>
            <span className="min-w-0">
              <IntentLink to={hit.href} className="font-semibold text-ink transition-colors after:absolute after:inset-0 after:content-[''] group-hover:text-accent">{hit.name}</IntentLink>
              {hit.kicker && <span className="block truncate text-ui-label text-ink-4">{hit.kicker}</span>}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
