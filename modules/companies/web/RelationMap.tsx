import { useEffect, useId, useRef, useState } from "react";
import { IntentLink } from "@aihot/web/components/ui/IntentLink";
import type { RelationEdge, RelationNode, Relations } from "../hot.ts";

type Tone = "accent" | "ink" | "hot";
interface Line extends RelationEdge { d: string; tone: Tone }
interface Box { left: number; right: number; top: number; bottom: number; mid: number }

const TONE: Record<Tone, { stroke: string; fill: string }> = {
  accent: { stroke: "stroke-accent", fill: "fill-accent" },
  ink: { stroke: "stroke-ink-4", fill: "fill-ink-4" },
  hot: { stroke: "stroke-hot", fill: "fill-hot" },
};

/** 从 a 画到 b。分在两栏的走 S 形，跨过本条的从它上方或下方绕；同一栏（手机上全在一栏）的在栏外侧绕个弧。 */
function pathOf(a: Box, ay: number, b: Box, by: number, self: Box): string {
  if (a.right <= b.left || b.right <= a.left) {
    const [sx, ex] = a.right <= b.left ? [a.right, b.left] : [a.left, b.right];
    if (Math.min(sx, ex) < self.left && Math.max(sx, ex) > self.right) {
      const y = (ay + by) / 2 < self.mid ? self.top - 16 : self.bottom + 16;
      const [near, far] = sx < ex ? [self.left, self.right] : [self.right, self.left];
      return `M${sx} ${ay} C${(sx + near) / 2} ${ay} ${near} ${y} ${(self.left + self.right) / 2} ${y} S${(far + ex) / 2} ${by} ${ex} ${by}`;
    }
    const mid = (sx + ex) / 2;
    return `M${sx} ${ay} C${mid} ${ay} ${mid} ${by} ${ex} ${by}`;
  }
  const right = a.left >= self.right;
  const sx = right ? a.right : a.left;
  const ex = right ? b.right : b.left;
  const bulge = Math.min(26, 8 + Math.abs(by - ay) / 5) * (right ? 1 : -1);
  return `M${sx} ${ay} C${sx + bulge} ${ay} ${ex + bulge} ${by} ${ex} ${by}`;
}

function Node({ node, dim, others, onFocus }: { node: RelationNode; dim: boolean; others: string[]; onFocus: (key: string | null) => void }) {
  const self = node.side === "self";
  const kind = node.href?.startsWith("/hot/models/") ? "模型" : node.href ? "论文" : "不在榜上";
  const body = (
    <>
      <span className="block text-ui-caption text-ink-4">{self ? `本条 · ${kind}` : kind}</span>
      <b className="line-clamp-2 text-ui-body-sm font-semibold text-ink">{node.name}</b>
      {node.how && <span className="mt-0.5 line-clamp-2 text-ui-caption text-ink-3">{node.how}</span>}
      {others.length > 0 && <span className="sr-only">，也连着：{others.join("、")}</span>}
    </>
  );
  const box = `block px-3 py-2 ${self ? "rounded-card border-2 border-accent bg-accent-softer" : "card"}`;
  return (
    <div
      data-node={node.key}
      className={`relative transition-opacity ${dim ? "opacity-35" : ""}`}
      onMouseEnter={() => onFocus(node.key)}
      onMouseLeave={() => onFocus(null)}
      onFocus={() => onFocus(node.key)}
      onBlur={() => onFocus(null)}
    >
      {node.href && !self ? <IntentLink to={node.href} className={`${box} hover:border-line-strong`}>{body}</IntentLink> : <div className={box}>{body}</div>}
    </div>
  );
}

function Column({ title, nodes, className, ...rest }: { title: string; nodes: RelationNode[]; className: string; dimmed: (key: string) => boolean; othersOf: (key: string) => string[]; onFocus: (key: string | null) => void }) {
  if (!nodes.length) return null;
  return (
    <div className={`grid content-center gap-2 ${className}`}>
      <h3 className="text-ui-caption font-semibold text-ink-3">{title}</h3>
      {nodes.map((node) => <Node key={node.key} node={node} dim={rest.dimmed(node.key)} others={rest.othersOf(node.key)} onFocus={rest.onFocus} />)}
    </div>
  );
}

/** 节点是普通链接，先渲染出来；连线等浏览器量好位置再画，窗口一变就重画。 */
export function RelationMap({ relations, upTitle, downTitle }: { relations: Relations; upTitle: string; downTitle: string }) {
  const box = useRef<HTMLDivElement>(null);
  const marker = useId().replace(/:/g, "");
  const [lines, setLines] = useState<Line[]>([]);
  const [focus, setFocus] = useState<string | null>(null);
  const [self, ...rest] = relations.nodes;
  const up = rest.filter((node) => node.side === "up");
  const down = rest.filter((node) => node.side === "down");

  useEffect(() => {
    const element = box.current;
    if (!element || !self) return;
    const draw = () => {
      const base = element.getBoundingClientRect();
      const boxes = new Map([...element.querySelectorAll<HTMLElement>("[data-node]")].map((node) => {
        const rect = node.getBoundingClientRect();
        return [node.dataset.node ?? "", { left: rect.left - base.left, right: rect.right - base.left, top: rect.top - base.top, bottom: rect.bottom - base.top, mid: rect.top + rect.height / 2 - base.top }];
      }));
      const center = boxes.get(self.key);
      if (!center) return;
      // 手机上一栏排下来，本条上下的顺序已经说明了和它的关系，只画两边条目之间的线。
      const stacked = center.right - center.left > base.width * 0.6;
      // 连到本条的线按另一头的高低，在本条边上排开，不挤在一个点。
      const range = (nodes: RelationNode[]) => nodes.flatMap((node) => boxes.get(node.key)?.mid ?? []);
      const spans = { up: range(relations.nodes.filter((node) => node.side === "up")), down: range(relations.nodes.filter((node) => node.side === "down")) };
      const port = (other: RelationNode | undefined, otherY: number) => {
        const ys = spans[other?.side === "up" ? "up" : "down"];
        const low = Math.min(...ys);
        const high = Math.max(...ys);
        return high > low ? center.top + 8 + ((otherY - low) / (high - low)) * (center.bottom - center.top - 16) : center.mid;
      };
      const nodeOf = new Map(relations.nodes.map((node) => [node.key, node]));
      setLines(relations.edges.flatMap((edge): Line[] => {
        const a = boxes.get(edge.from);
        const b = boxes.get(edge.to);
        const touches = edge.from === self.key || edge.to === self.key;
        if (!a || !b || (stacked && touches)) return [];
        const ay = edge.from === self.key ? port(nodeOf.get(edge.to), b.mid) : a.mid;
        const by = edge.to === self.key ? port(nodeOf.get(edge.from), a.mid) : b.mid;
        return [{ ...edge, d: pathOf(a, ay, b, by, center), tone: !touches ? "hot" : edge.kind === "builds" ? "accent" : "ink" }];
      }));
    };
    draw();
    const resize = new ResizeObserver(draw);
    resize.observe(element);
    return () => resize.disconnect();
  }, [relations, self]);

  if (!self) return null;
  const touches = (edge: RelationEdge, key: string) => edge.from === key || edge.to === key;
  const linked = focus ? new Set(relations.edges.flatMap((edge) => touches(edge, focus) ? [edge.from, edge.to] : [])) : null;
  const names = new Map(relations.nodes.map((node) => [node.key, node.name]));
  const othersOf = (key: string) => key === self.key ? [] : relations.edges.flatMap((edge) => touches(edge, key) ? [edge.from === key ? edge.to : edge.from] : []).filter((other) => other !== self.key).map((other) => names.get(other) ?? other);
  const shared = { dimmed: (key: string) => !!linked && !linked.has(key), othersOf, onFocus: setFocus };
  const grid = up.length && down.length
    ? "md:grid-cols-[minmax(0,1fr)_minmax(0,11rem)_minmax(0,1fr)]"
    : up.length ? "md:grid-cols-[minmax(0,1fr)_minmax(0,11rem)]" : "md:grid-cols-[minmax(0,11rem)_minmax(0,1fr)]";
  const kinds = new Set(relations.edges.map((edge) => edge.kind));

  return (
    <>
      <div ref={box} className={`relative grid gap-y-3 pl-7 md:items-center md:gap-x-14 md:pl-0 ${grid}`}>
        <svg className="pointer-events-none absolute inset-0 size-full overflow-visible" aria-hidden="true">
          <defs>
            {(Object.keys(TONE) as Tone[]).map((tone) => (
              <marker key={tone} id={`${marker}-${tone}`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto">
                <path d="M0 0L8 4L0 8z" className={TONE[tone].fill} />
              </marker>
            ))}
          </defs>
          {lines.map((line) => {
            const lit = !focus || touches(line, focus);
            return (
              <path
                key={`${line.from}>${line.to}`}
                d={line.d}
                fill="none"
                className={`transition-opacity ${TONE[line.tone].stroke}`}
                strokeWidth={line.kind === "builds" ? 1.6 : 1.2}
                strokeDasharray={line.kind === "cites" ? "4 3" : undefined}
                opacity={lit ? 0.9 : 0.1}
                markerEnd={`url(#${marker}-${line.tone})`}
              />
            );
          })}
        </svg>
        <Column title={upTitle} nodes={up} className="md:pl-7" {...shared} />
        <div className="grid content-center"><Node node={self} dim={false} others={[]} onFocus={setFocus} /></div>
        <Column title={downTitle} nodes={down} className="md:pr-7" {...shared} />
      </div>
      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-ui-caption text-ink-4">
        {kinds.has("builds") && <span><svg className="mr-1 inline align-middle" width="22" height="6" aria-hidden="true"><path d="M0 3H22" className="stroke-accent" strokeWidth="1.6" /></svg>建立在前者上面（模型谱系）</span>}
        {kinds.has("cites") && <span><svg className="mr-1 inline align-middle" width="22" height="6" aria-hidden="true"><path d="M0 3H22" className="stroke-ink-4" strokeWidth="1.2" strokeDasharray="4 3" /></svg>参考文献里引用了前者</span>}
        {lines.some((line) => line.tone === "hot") && <span><svg className="mr-1 inline align-middle" width="22" height="6" aria-hidden="true"><path d="M0 3H22" className="stroke-hot" strokeWidth="1.4" /></svg>红线：图里其他条目彼此之间</span>}
        <span>箭头从先有的指向用到它的。指着一条，只看它的连线。</span>
      </p>
    </>
  );
}
