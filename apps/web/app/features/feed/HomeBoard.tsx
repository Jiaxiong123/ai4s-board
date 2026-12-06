import { useState, type ReactNode } from "react";
import type { BoardCard, HomeBoard as Board } from "@aihot/contracts/site";
import { IntentLink } from "../../components/ui/IntentLink";
import { relativeTime } from "../../lib/format";
import { useT } from "../../lib/i18n";

function Cover({ src, className }: { src: string; className?: string }) {
  const [ok, setOk] = useState(true);
  if (!ok) return null;
  return <img src={src} alt="" className={className} onError={() => setOk(false)} />;
}

function Meta({ card }: { card: BoardCard }) {
  const t = useT();
  const score = Math.round(card.score);
  return (
    <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-ui-caption text-ink-4">
      <span className="text-ink-3">{card.source}</span>
      <span className="num">{t(`${score} 分`, `${score} pts`)}</span>
      <time dateTime={card.at} suppressHydrationWarning>{relativeTime(card.at)}</time>
    </p>
  );
}

function Lead({ card }: { card: BoardCard }) {
  return (
    <article className="card card-hover group relative grid overflow-hidden lg:grid-cols-[1.2fr_1fr]">
      {card.cover && <Cover src={card.cover} className="aspect-[16/9] h-full w-full bg-white object-cover" />}
      <div className={`flex flex-col justify-center p-4 sm:p-6 ${card.cover ? "" : "lg:col-span-2"}`}>
        <h3 className="text-ui-heading font-bold leading-[1.4] text-ink group-hover:text-accent">
          <IntentLink to={`/items/${card.id}`} className="after:absolute after:inset-0">{card.title}</IntentLink>
        </h3>
        {card.summary && <p className="mt-2 line-clamp-4 text-ui-label leading-relaxed text-ink-3">{card.summary}</p>}
        <Meta card={card} />
      </div>
    </article>
  );
}

function Side({ card }: { card: BoardCard }) {
  return (
    <article className="card card-hover group relative flex flex-col overflow-hidden">
      {card.cover && <Cover src={card.cover} className="aspect-[2/1] w-full bg-white object-cover object-top" />}
      <div className="p-4">
        <h3 className="line-clamp-2 text-ui-body font-semibold leading-snug text-ink group-hover:text-accent">
          <IntentLink to={`/items/${card.id}`} className="after:absolute after:inset-0">{card.title}</IntentLink>
        </h3>
        <Meta card={card} />
      </div>
    </article>
  );
}

function CompanyRow({ card }: { card: BoardCard }) {
  return (
    <li className="group relative flex items-baseline gap-3 px-4 py-3 sm:px-5">
      {card.company && <span className="shrink-0 rounded-control border border-line px-2 py-0.5 text-ui-caption text-ink-3">{card.company}</span>}
      <h3 className="min-w-0 flex-1 text-ui-body leading-snug text-ink group-hover:text-accent sm:truncate">
        <IntentLink to={`/items/${card.id}`} className="after:absolute after:inset-0">{card.title}</IntentLink>
      </h3>
      <time dateTime={card.at} className="hidden shrink-0 text-ui-caption text-ink-4 sm:block" suppressHydrationWarning>{relativeTime(card.at)}</time>
    </li>
  );
}

function Row({ card }: { card: BoardCard }) {
  return (
    <li className="group relative px-4 py-3 sm:px-5">
      <h3 className="text-ui-body font-semibold leading-snug text-ink group-hover:text-accent">
        <IntentLink to={`/items/${card.id}`} className="after:absolute after:inset-0">{card.title}</IntentLink>
      </h3>
      {card.summary && <p className="mt-1 line-clamp-2 text-ui-label leading-relaxed text-ink-3">{card.summary}</p>}
      <Meta card={card} />
    </li>
  );
}

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="mt-6">
      <div className="mb-2.5 flex items-baseline justify-between gap-3 px-0.5">
        <h2 className="text-ui-body font-bold text-ink">{title}</h2>
        {note && <p className="text-ui-caption text-ink-4">{note}</p>}
      </div>
      {children}
    </section>
  );
}

export function HomeBoard({ board }: { board: Board }) {
  const t = useT();
  const [lead, ...rest] = board.highlights;
  if (!lead && board.companies.length === 0 && board.papers.length === 0) return null;
  return (
    <div className="mb-2">
      {lead && (
        <Section title={t("今日重点", "Highlights")} note={t("按评分、新鲜度和来源数", "Score, freshness and sources")}>
          <Lead card={lead} />
          {rest.length > 0 && (
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {rest.map((card) => <Side key={card.id} card={card} />)}
            </div>
          )}
        </Section>
      )}
      {board.companies.length > 0 && (
        <Section title={t("企业快讯", "Company news")}>
          <ul className="card divide-y divide-line-soft overflow-hidden">
            {board.companies.map((card) => <CompanyRow key={card.id} card={card} />)}
          </ul>
        </Section>
      )}
      {board.papers.length > 0 && (
        <Section title={t("最新论文", "New papers")} note={t("同一来源最多 3 条", "Up to 3 from each source")}>
          <ul className="card divide-y divide-line-soft overflow-hidden">
            {board.papers.map((card) => <Row key={card.id} card={card} />)}
          </ul>
          {board.papersMore.length > 0 && (
            <details className="disclosure mt-2 text-ui-label text-ink-3">
              <summary className="cursor-pointer py-2">{t(`还有 ${board.papersMore.length} 条，展开`, `Show ${board.papersMore.length} more`)}</summary>
              <ul className="card mt-1 divide-y divide-line-soft overflow-hidden">
                {board.papersMore.map((card) => <Row key={card.id} card={card} />)}
              </ul>
            </details>
          )}
        </Section>
      )}
    </div>
  );
}
