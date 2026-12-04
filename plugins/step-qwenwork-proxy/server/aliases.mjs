export const ALIASES = Object.freeze([
  { alias: 'qwenwork--flash', source: 'qwenwork/flash', displayName: 'QwenWork · 标准', vision: true },
  { alias: 'qwenwork--pro', source: 'qwenwork/pro', displayName: 'QwenWork · 高级', vision: false },
  { alias: 'qwenwork--qwen4-max', source: 'qwenwork/qwen4-max', displayName: 'QwenWork · Qwen4-Max', vision: true },
  { alias: 'qwenwork--qwen3.8-max-preview', source: 'qwenwork/qwen3.8-max-preview', displayName: 'QwenWork · Qwen3.8-Max', vision: true },
  { alias: 'qwenwork--qwen3.8-flash', source: 'qwenwork/qwen3.8-flash', displayName: 'QwenWork · Qwen3.8-Flash', vision: true },
  { alias: 'qwenwork--minimax-m3.1-flash', source: 'qwenwork/minimax-m3.1-flash', displayName: 'QwenWork · MiniMax-M3.1-Flash', vision: true },
  { alias: 'qwenwork--glm-5.4', source: 'qwenwork/glm-5.4', displayName: 'QwenWork · GLM-5.4', vision: false },
  { alias: 'qwenwork--ling-3.1-flash', source: 'qwenwork/ling-3.1-flash', displayName: 'QwenWork · Ling-3.1-Flash', vision: false },
  { alias: 'qwenwork--deepseek-flash', source: 'qwenwork/deepseek-flash', displayName: 'QwenWork · DeepSeek-V4.1-Flash', vision: true },
  { alias: 'qwenwork--deepseek-v4-pro', source: 'qwenwork/deepseek-v4-pro', displayName: 'QwenWork · Deepseek-V4-Pro', vision: false },
  { alias: 'qwenwork--glm-5.3', source: 'qwenwork/glm-5.3', displayName: 'QwenWork · GLM-5.3', vision: false },
  { alias: 'qwenwork--glm-5.3-flash', source: 'qwenwork/glm-5.3-flash', displayName: 'QwenWork · GLM-5.3-Flash', vision: true },
  { alias: 'qwenwork--kimi-k3.1-pro', source: 'qwenwork/kimi-k3.1-pro', displayName: 'QwenWork · Kimi-K3.1-Pro', vision: true },
  { alias: 'qwenwork--step-5-preview', source: 'qwenwork/step-5-preview', displayName: 'QwenWork · Step-5-Preview', vision: true },
]);

const byAlias = new Map(ALIASES.map((item) => [item.alias, item]));

export function resolveAlias(model) {
  return byAlias.get(String(model ?? '').trim()) ?? null;
}

export function listAliases() {
  return ALIASES.map((item) => ({ ...item }));
}
