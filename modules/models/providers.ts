/** 可以选的模型来源，都是 OpenAI 格式的接口。keyUrl 是去哪里拿密钥；没有的不需要密钥。 */
export interface Provider {
  id: string;
  name: string;
  note: string;
  baseUrl: string;
  keyUrl: string | null;
}

export const PROVIDERS: readonly Provider[] = [
  { id: "magpie", name: "magpie", note: "本机已登录的各家模型", baseUrl: "http://127.0.0.1:3425/v1", keyUrl: null },
  { id: "openrouter", name: "OpenRouter", note: "一个密钥用各家，有免费模型", baseUrl: "https://openrouter.ai/api/v1", keyUrl: "https://openrouter.ai/keys" },
  { id: "deepseek", name: "DeepSeek", note: "便宜，中文好", baseUrl: "https://api.deepseek.com/v1", keyUrl: "https://platform.deepseek.com/api_keys" },
  { id: "openai", name: "OpenAI", note: "GPT 系列", baseUrl: "https://api.openai.com/v1", keyUrl: "https://platform.openai.com/api-keys" },
  { id: "anthropic", name: "Claude", note: "Anthropic 官方", baseUrl: "https://api.anthropic.com/v1", keyUrl: "https://console.anthropic.com/settings/keys" },
  { id: "xai", name: "Grok", note: "xAI 官方", baseUrl: "https://api.x.ai/v1", keyUrl: "https://console.x.ai" },
  { id: "qwen", name: "通义千问", note: "阿里云百炼", baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1", keyUrl: "https://bailian.console.aliyun.com/?tab=model#/api-key" },
  { id: "zhipu", name: "智谱 GLM", note: "智谱开放平台", baseUrl: "https://open.bigmodel.cn/api/paas/v4", keyUrl: "https://open.bigmodel.cn/usercenter/apikeys" },
  { id: "kimi", name: "Kimi", note: "月之暗面", baseUrl: "https://api.moonshot.cn/v1", keyUrl: "https://platform.moonshot.cn/console/api-keys" },
  { id: "ollama", name: "Ollama", note: "本机模型，完全免费", baseUrl: "http://127.0.0.1:11434/v1", keyUrl: null },
];
