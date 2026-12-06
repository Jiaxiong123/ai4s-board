// 「AI 模型」设置：选来源、填密钥、选模型，测试通过才保存。密钥只存在本机 .data/model.json，接口从不把它发回页面。
import type { FastifyRequest } from "fastify";
import { sql } from "@aihot/backend/db";
import { defineServerModule } from "@aihot/backend/modules";
import { extraFor, readLocalModel, saveLocalModel } from "@aihot/backend/providers/local-model";
import { PROVIDERS } from "./providers.ts";

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
const headers = (key: string) => ({ "content-type": "application/json", authorization: `Bearer ${key || "local"}`, "x-api-key": key || "local", "anthropic-version": "2023-06-01" });

/**
 * 网站只听本机，没有登录；别的网页借浏览器发来的请求靠来源地址挡掉。
 * shortcut: 只靠本机监听和来源检查，对外开放看板之前要加登录。
 */
export function fromThisSite(origin: string | undefined, host = process.env.SITE_URL ?? "http://127.0.0.1:3000"): boolean {
  if (!origin) return false;
  const port = new URL(host).port;
  return [new URL(host).origin, `http://127.0.0.1:${port}`, `http://localhost:${port}`].includes(origin);
}

export interface ModelOption { id: string; name: string; free: boolean; price: string | null }

/** 接口返回的模型列表：标出免费的，有价格的写成每百万 token 的美元价。 */
export function modelOptions(raw: unknown): ModelOption[] {
  const data = (raw as { data?: unknown } | null)?.data;
  return (Array.isArray(data) ? data : []).flatMap((item: Record<string, any>) => {
    if (typeof item?.id !== "string") return [];
    const [input, output] = [Number(item.pricing?.prompt), Number(item.pricing?.completion)];
    const priced = !!item.pricing && input >= 0 && output >= 0;
    const free = item.id.endsWith(":free") || (priced && input === 0 && output === 0);
    const usd = (n: number) => `$${Number((n * 1e6).toPrecision(3))}`;
    return [{ id: item.id, name: text(item.magpie_label) || text(item.name) || text(item.display_name) || item.id, free, price: priced && !free ? `${usd(input)} / ${usd(output)}` : null }];
  }).sort((a, b) => Number(b.free) - Number(a.free) || a.id.localeCompare(b.id));
}

function chosen(body: unknown) {
  const input = (body ?? {}) as Record<string, unknown>;
  const provider = PROVIDERS.find((item) => item.id === input.provider);
  const key = text(input.key) || (provider && readLocalModel()?.keys[provider.id]) || "";
  return { provider, key, model: text(input.model) };
}

/** 服务商报错里给人看的那一句。 */
function reason(status: number, raw: string): string {
  if (status === 401 || status === 403) return "密钥不对，或者没有权限用这个模型。";
  if (status === 402) return "账户余额不足。";
  if (status === 429) return "请求太频繁或额度用完了，过一会儿再试。";
  try {
    const error = JSON.parse(raw).error;
    return text(error?.message ?? error).slice(0, 200) || `服务返回 ${status}`;
  } catch {
    return `服务返回 ${status}`;
  }
}

/** 照看板平时的样子问一次，看能不能用。 */
async function tryModel(baseUrl: string, key: string, model: string, jsonMode: boolean): Promise<{ ok: true; ms: number } | { ok: false; status: number; error: string }> {
  const started = Date.now();
  const extra = extraFor(baseUrl);
  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST", headers: headers(key), signal: AbortSignal.timeout(90_000),
    body: JSON.stringify({
      model, temperature: 0, max_tokens: 4000, ...(jsonMode ? { response_format: { type: "json_object" } } : {}), ...(extra ? JSON.parse(extra) : {}),
      messages: [{ role: "user", content: '只输出 JSON：{"ok":true}' }],
    }),
  });
  const raw = await res.text();
  if (!res.ok) return { ok: false, status: res.status, error: reason(res.status, raw) };
  return /"ok\\?"\s*:\s*true/.test(raw) ? { ok: true, ms: Date.now() - started } : { ok: false, status: 200, error: "模型有回应，但没有按要求的格式回答，换一个试试。" };
}

const unreachable = (name: string) => ({ error: name === "magpie" || name === "Ollama" ? `连不上 ${name}，先确认它在这台电脑上开着。` : `连不上 ${name}，检查一下网络。` });

export default defineServerModule({
  name: "models",
  http(app) {
    app.get("/api/model-settings", async (_req, reply) => {
      reply.header("cache-control", "no-store");
      const local = readLocalModel();
      const baseUrl = local?.baseUrl ?? process.env.LLM_BASE_URL ?? "";
      const [use] = await sql<{ used: number; cap: number }[]>`
        SELECT (SELECT count(*)::int FROM receipt_attempts WHERE service = 'llm' AND origin = 'live' AND started_at > now() - interval '1 day') AS used,
               (SELECT per_day FROM budgets WHERE service = 'llm') AS cap`;
      return {
        provider: local?.provider ?? PROVIDERS.find((item) => item.baseUrl === baseUrl)?.id ?? null,
        model: local?.model ?? process.env.LLM_MODEL ?? null,
        savedKeys: Object.entries(local?.keys ?? {}).flatMap(([id, key]) => (key ? [id] : [])),
        used: use?.used ?? 0,
        cap: use?.cap ?? null,
      };
    });
    const guard = (req: FastifyRequest) => fromThisSite(req.headers.origin);
    app.post("/api/model-settings/list", async (req, reply) => {
      if (!guard(req)) return reply.code(403).send({ error: "只能在看板页面里操作。" });
      const { provider, key } = chosen(req.body);
      if (!provider) return reply.code(400).send({ error: "先选一个来源。" });
      try {
        const res = await fetch(`${provider.baseUrl}/models`, { headers: headers(key), signal: AbortSignal.timeout(20_000) });
        const raw = await res.text();
        if (!res.ok) return reply.code(400).send({ error: reason(res.status, raw) });
        return { models: modelOptions(JSON.parse(raw)) };
      } catch {
        return reply.code(400).send(unreachable(provider.name));
      }
    });
    app.post("/api/model-settings/save", async (req, reply) => {
      if (!guard(req)) return reply.code(403).send({ error: "只能在看板页面里操作。" });
      const { provider, key, model } = chosen(req.body);
      if (!provider || !model) return reply.code(400).send({ error: "先选来源和模型。" });
      if (provider.keyUrl && !key) return reply.code(400).send({ error: "先填密钥。" });
      try {
        let jsonMode = true;
        let result = await tryModel(provider.baseUrl, key, model, true);
        if (!result.ok && (result.status === 400 || result.status === 422)) {
          const plain = await tryModel(provider.baseUrl, key, model, false);
          if (plain.ok) [result, jsonMode] = [plain, false];
        }
        if (!result.ok) return reply.code(400).send({ error: result.error });
        const free = (req.body as { free?: unknown }).free === true || model.endsWith(":free");
        saveLocalModel({ provider: provider.id, baseUrl: provider.baseUrl, model, free, jsonMode, keys: { ...readLocalModel()?.keys, ...(key ? { [provider.id]: key } : {}) } });
        return { ms: result.ms };
      } catch {
        return reply.code(400).send(unreachable(provider.name));
      }
    });
  },
});
