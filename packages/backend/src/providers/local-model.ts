// The model chosen on the settings page. It is kept in .data/model.json (owner-readable only, with the keys) and
// takes the place of .env's LLM_*. Every process reads it again when it changes, so a choice needs no restart.
import { mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { config, isProduction } from "../config.ts";

export interface LocalModel {
  provider: string;
  baseUrl: string;
  model: string;
  free: boolean;
  /** false: the service refuses response_format. */
  jsonMode: boolean;
  /** One key per provider, so switching back needs no new one. */
  keys: Record<string, string>;
}

const file = () => path.join(config.dataDir, "model.json");

export function readLocalModel(): LocalModel | null {
  try {
    return JSON.parse(readFileSync(file(), "utf8")) as LocalModel;
  } catch {
    return null;
  }
}

export function saveLocalModel(value: LocalModel): void {
  mkdirSync(config.dataDir, { recursive: true });
  const draft = `${file()}.${process.pid}`;
  writeFileSync(draft, JSON.stringify(value), { mode: 0o600 });
  renameSync(draft, file());
}

/** Request parameters a service needs: DeepSeek's thinking would spend the answer's room. */
export function extraFor(baseUrl: string): string {
  return baseUrl.includes("api.deepseek.com") ? '{"thinking":{"type":"disabled"}}' : "";
}

let applied = 0;
export function applyLocalModel(): void {
  if (!isProduction) return; // tests and development never use the reader's own model and key
  const changed = statSync(file(), { throwIfNoEntry: false })?.mtimeMs ?? 0;
  if (changed === applied) return;
  const local = readLocalModel();
  if (!local) return;
  applied = changed;
  Object.assign(process.env, {
    LLM_BASE_URL: local.baseUrl,
    LLM_API_KEY: local.keys[local.provider] || "local",
    LLM_MODEL: local.model,
    LLM_JSON_MODE: String(local.jsonMode),
    LLM_EXTRA_JSON: extraFor(local.baseUrl),
    // Free tiers refuse bursts (OpenRouter's, and magpie then blocks the model for an hour).
    LLM_MIN_INTERVAL_MS: local.free ? "30000" : "0",
  });
}
