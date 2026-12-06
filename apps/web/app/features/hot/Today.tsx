import type { TodayPick } from "@aihot/companies/hot";
import { IntentLink } from "../../components/ui/IntentLink";
import { useT } from "../../lib/i18n";

/** 页面上方一张小卡：药物、模型、论文各挑一件，一件一行。挑法和那句话都由程序照数字定，写在 hot.ts 的 todayPicks。 */
export function Today({ picks }: { picks?: TodayPick[] }) {
  const t = useT();
  if (!picks?.length) return null;
  return (
    <section aria-label={t("今天值得看", "Worth a look today")} className="card mb-4 px-5 py-3.5">
      <h2 className="text-ui-caption font-semibold tracking-[0.08em] text-hot">{t("今天值得看", "Worth a look today")}</h2>
      <ol className="mt-2 space-y-2">
        {picks.map((pick) => (
          <li key={pick.kind} className="grid gap-x-3 text-ui-label leading-[1.6] sm:grid-cols-[9.5rem_minmax(0,1fr)]">
            <span className="text-ui-caption-md text-ink-4 sm:pt-px">{pick.why}</span>
            <span className="line-clamp-2 min-w-0 sm:line-clamp-none">
              <IntentLink to={pick.href} className="font-semibold text-ink hover:text-accent">{pick.name}</IntentLink>
              <span className="text-ink-3">{t("：", ": ")}{pick.text}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
