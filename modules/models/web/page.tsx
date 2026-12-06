import { useEffect, useState, type ReactNode } from "react";
import { useLoaderData, useRevalidator } from "react-router";
import { EmptyState } from "@aihot/web/components/ui/Page";
import { buttonClass } from "@aihot/web/components/ui/Controls";
import { PhoneBar } from "@aihot/web/components/shell/PhoneBar";
import type { Screen } from "@aihot/web/components/shell/screens";
import { loadOr404 } from "@aihot/web/lib/api.server";
import { L } from "@aihot/web/lib/i18n";
import { pageMeta } from "@aihot/web/lib/seo";
import { PROVIDERS } from "../providers.ts";

interface Current { provider: string | null; model: string | null; savedKeys: string[]; used: number; cap: number | null }
interface Option { id: string; name: string; free: boolean; price: string | null }

export const handle: Screen = { tab: "me", name: L("AI 模型", "AI model") };

export async function loader({ request }: { request: Request }) {
  return loadOr404<Current>("/api/model-settings", { signal: request.signal });
}

export function meta() {
  return pageMeta({ locale: "zh", title: "AI 模型", description: "选择看板用哪个 AI 模型。", path: "/settings", noindex: true });
}

async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`/api/model-settings/${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "没有成功，再试一次。");
  return data as T;
}

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <section className="mt-7">
      <h2 className="mb-2.5 text-ui-body font-bold text-ink"><span className="num mr-2 text-ink-4">{n}</span>{title}</h2>
      {children}
    </section>
  );
}

const FIELD = "h-11 w-full rounded-control border border-line-strong bg-surface px-3.5 text-ui-body-sm text-ink outline-none placeholder:text-ink-4 focus:border-accent";

export default function ModelSettings() {
  const current = useLoaderData<typeof loader>();
  const { revalidate } = useRevalidator();
  const [providerId, setProviderId] = useState(current.provider ?? "magpie");
  const [key, setKey] = useState("");
  const [models, setModels] = useState<Option[] | null>(null);
  const [filter, setFilter] = useState("");
  const [model, setModel] = useState(current.model ?? "");
  const [busy, setBusy] = useState<"list" | "save" | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const provider = PROVIDERS.find((item) => item.id === providerId)!;
  const hasKey = !provider.keyUrl || current.savedKeys.includes(providerId);

  const list = async (id = providerId, typed = key) => {
    setBusy("list");
    setMessage(null);
    try {
      setModels((await post<{ models: Option[] }>("list", { provider: id, key: typed })).models);
    } catch (error) {
      setModels(null);
      setMessage({ ok: false, text: (error as Error).message });
    }
    setBusy(null);
  };
  // 不用填密钥的，选中就读出模型。
  useEffect(() => { if (hasKey) void list(providerId, ""); }, [providerId]); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = (id: string) => {
    if (id === providerId) return;
    setProviderId(id);
    setKey("");
    setModels(null);
    setFilter("");
    setMessage(null);
    setModel(id === current.provider ? current.model ?? "" : "");
  };
  const save = async () => {
    setBusy("save");
    setMessage(null);
    try {
      const { ms } = await post<{ ms: number }>("save", { provider: providerId, key, model, free: models?.find((item) => item.id === model)?.free });
      setKey("");
      setMessage({ ok: true, text: `可以用，${(ms / 1000).toFixed(1)} 秒就有回应。已经换成这个模型，新内容会用它处理。` });
      revalidate();
    } catch (error) {
      setMessage({ ok: false, text: (error as Error).message });
    }
    setBusy(null);
  };

  const words = filter.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = (models ?? []).filter((item) => words.every((word) => `${item.id} ${item.name}`.toLowerCase().includes(word)));
  return (
    <div className="max-w-[860px] pb-16">
      <PhoneBar title="AI 模型" />
      <header className="pt-3 lg:pt-1">
        <h1 data-page-title="" className="text-ui-heading-lg font-semibold leading-[1.3] text-ink">AI 模型</h1>
        <p className="mt-1.5 text-ui-label leading-relaxed text-ink-3">看板用它来筛选、打分和写中文摘要。</p>
      </header>

      <div className="card mt-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 py-4">
        <div className="min-w-0">
          <p className="text-ui-caption text-ink-4">正在使用</p>
          <p className="mt-0.5 break-all text-ui-body font-semibold text-ink">{current.model ?? "还没有选模型"}</p>
          <p className="mt-0.5 text-ui-caption text-ink-3">{PROVIDERS.find((item) => item.id === current.provider)?.name ?? ""}</p>
        </div>
        <p className="text-ui-caption text-ink-3">过去 24 小时调用 <span className="num font-semibold text-ink">{current.used}</span>{current.cap != null && <> / {current.cap}</>} 次</p>
      </div>

      <Step n={1} title="选来源">
        <div role="radiogroup" aria-label="来源" className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
          {PROVIDERS.map((item) => (
            <button
              key={item.id} type="button" role="radio" aria-checked={item.id === providerId} onClick={() => pick(item.id)}
              className={`rounded-card border px-3.5 py-3 text-left transition-colors ${item.id === providerId ? "border-accent bg-accent-soft" : "border-line bg-surface hover:border-ink-4"}`}
            >
              <span className="block text-ui-label font-semibold text-ink">{item.name}</span>
              <span className="mt-0.5 block text-ui-caption leading-snug text-ink-4">{item.note}</span>
            </button>
          ))}
        </div>
      </Step>

      {provider.keyUrl && (
        <Step n={2} title="填密钥">
          <form className="flex gap-2.5" onSubmit={(event) => { event.preventDefault(); void list(); }}>
            <input type="password" autoComplete="off" spellCheck={false} aria-label={`${provider.name} 的密钥`} value={key} onChange={(event) => setKey(event.target.value)} placeholder={hasKey ? "已经存过，不改就留空" : "把 API Key 粘贴到这里"} className={FIELD} />
            <button type="submit" disabled={busy !== null || (!key && !hasKey)} className={`${buttonClass("secondary", "lg")} shrink-0`}>读取模型</button>
          </form>
          <p className="mt-2 text-ui-caption text-ink-4">只存在这台电脑上。还没有的话，<a href={provider.keyUrl} target="_blank" rel="noopener noreferrer" className="text-accent underline underline-offset-2">去 {provider.name} 拿一个</a>。</p>
        </Step>
      )}

      <Step n={provider.keyUrl ? 3 : 2} title="选模型">
        {models ? (
          <>
            <input type="search" aria-label="搜索模型" value={filter} onChange={(event) => setFilter(event.target.value)} placeholder={`在 ${models.length} 个模型里找`} className={FIELD} />
            <ul role="radiogroup" aria-label="模型" className="card mt-2.5 max-h-[340px] divide-y divide-line-soft overflow-y-auto">
              {shown.map((item) => (
                <li key={item.id}>
                  <button type="button" role="radio" aria-checked={item.id === model} onClick={() => setModel(item.id)} className={`flex w-full items-center gap-3 px-4 py-2.5 text-left ${item.id === model ? "bg-accent-soft" : "hover:bg-bg-sunk"}`}>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-ui-label font-medium text-ink">{item.name}</span>
                      {item.name !== item.id && <span className="block truncate text-ui-caption text-ink-4">{item.id}</span>}
                    </span>
                    <span className={`num shrink-0 text-ui-caption ${item.free ? "font-semibold text-accent" : "text-ink-4"}`}>{item.free ? "免费" : item.price}</span>
                  </button>
                </li>
              ))}
              {shown.length === 0 && <li><EmptyState title="没有找到">换个词试试。</EmptyState></li>}
            </ul>
            <p className="mt-2 text-ui-caption text-ink-4">价格是每百万 token 的输入 / 输出美元价。没标价格的，以服务商为准。</p>
          </>
        ) : (
          <p className="text-ui-label text-ink-4">{busy === "list" ? "正在读取模型…" : hasKey ? "没有读到模型。" : "填好密钥后点「读取模型」。"}</p>
        )}
      </Step>

      <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-3">
        <button type="button" onClick={save} disabled={busy !== null || !model || !models} className={buttonClass("primary", "lg")}>{busy === "save" ? "正在测试…" : "测试并使用"}</button>
        <p role="status" className={`min-w-0 flex-1 text-ui-label ${message?.ok ? "text-accent" : "text-hot"}`}>{message?.text}</p>
      </div>
    </div>
  );
}
