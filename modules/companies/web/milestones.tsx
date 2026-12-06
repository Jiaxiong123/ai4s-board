import { useEffect, useRef, useState } from "react";
import { IconChevronLeft, IconChevronRight } from "@aihot/web/components/icons";
import { IntentLink } from "@aihot/web/components/ui/IntentLink";
import { scrollBehavior } from "@aihot/web/lib/motion";
import { useT } from "@aihot/web/lib/i18n";
import { layout, when, type Milestone } from "../layout.ts";

export type { Milestone };

const CARD = 190;

/** 大事记：一条横着的时间轴，药物和技术在上面，合作和公司在下面，打开时停在最近的。 */
export function Milestones({ items }: { items: Milestone[] }) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  const [edge, setEdge] = useState({ start: false, end: true });
  const { placed, years, width } = layout(items, CARD);
  const look = () => {
    const el = box.current;
    if (el) setEdge({ start: el.scrollLeft < 8, end: el.scrollLeft + el.clientWidth > el.scrollWidth - 8 });
  };
  useEffect(() => {
    if (box.current) box.current.scrollLeft = box.current.scrollWidth;
    look();
  }, [items.length]);
  const move = (way: number) => box.current?.scrollBy({ left: way * box.current.clientWidth * 0.8, behavior: scrollBehavior() });
  const arrow = "flex size-8 items-center justify-center rounded-full border border-line text-ink-3 hover:border-ink-4 hover:text-ink disabled:opacity-35 touch:size-11";
  return (
    <section className="card overflow-hidden pb-4 pt-4">
      <div className="mb-3 flex items-center justify-between px-5">
        <h2 className="text-ui-body font-bold text-ink">
          {t("大事记", "Milestones")}
          <span className="ml-3 text-ui-caption font-normal text-ink-4">{items[0]!.date.slice(0, 4)}{t("年至今", " to now")}</span>
        </h2>
        <div className="flex gap-1.5">
          <button type="button" className={arrow} disabled={edge.start} onClick={() => move(-1)} aria-label={t("更早", "Earlier")}><IconChevronLeft size={16} /></button>
          <button type="button" className={arrow} disabled={edge.end} onClick={() => move(1)} aria-label={t("更近", "Later")}><IconChevronRight size={16} /></button>
        </div>
      </div>
      <div ref={box} onScroll={look} tabIndex={0} role="region" aria-label={t("大事记时间轴", "Milestone timeline")} className="overflow-x-auto overscroll-x-contain">
        <ol className="relative h-[236px]" style={{ width }}>
          <li aria-hidden="true" className="absolute left-5 right-14 top-[117px] h-px bg-line-strong" />
          <li aria-hidden="true" className="absolute right-4 top-[108px] text-ui-caption text-ink-4">{t("至今", "Now")}</li>
          {years.map(({ year, x }) => (
            <li key={year} aria-hidden="true" className="num absolute top-[106px] bg-surface px-2 text-ui-caption font-semibold text-ink-3" style={{ left: x }}>{year}</li>
          ))}
          {placed.map(({ item, x, up }) => {
            const inner = (
              <>
                <span className="block text-ui-caption text-ink-4"><span className="num font-semibold text-ink-3">{when(item.date)}</span> <span className={up ? "font-semibold text-accent" : ""}>{item.kind}</span></span>
                <span className="mt-1 line-clamp-2 text-ui-label font-medium leading-snug text-ink">{item.title}</span>
              </>
            );
            const card = `absolute left-0 flex h-[78px] flex-col overflow-hidden rounded-panel border border-line px-3 py-2 transition-colors hover:border-accent ${up ? "top-0 bg-surface" : "bottom-0 bg-bg-sunk"}`;
            return (
              <li key={`${item.date}${item.title}`} className="absolute inset-y-0" style={{ left: x, width: CARD }}>
                {item.url.startsWith("/")
                  ? <IntentLink to={item.url} title={item.title} className={card} style={{ width: CARD }}>{inner}</IntentLink>
                  : <a href={item.url} target="_blank" rel="noopener noreferrer" title={item.title} className={card} style={{ width: CARD }}>{inner}</a>}
                <span aria-hidden="true" className={`absolute left-[17px] w-px bg-line-strong ${up ? "top-[78px] h-[34px]" : "bottom-[78px] h-[34px]"}`} />
                <span aria-hidden="true" className={`absolute left-[13px] top-[113px] size-[9px] rounded-full border-2 ${up ? "border-accent bg-accent" : "border-accent bg-surface"}`} />
              </li>
            );
          })}
        </ol>
      </div>
      {items.some((item) => item.url.includes("accessdata.fda.gov")) && (
        <p className="mt-3 px-5 text-ui-caption text-ink-4">{t("FDA 获批按现在的持有公司归入，有些药是后来收购来的。", "FDA approvals are listed under today's owner; some were acquired later.")}</p>
      )}
    </section>
  );
}
