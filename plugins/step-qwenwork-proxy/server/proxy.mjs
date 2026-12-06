import { listAliases, resolveAlias } from './aliases.mjs';

const DEFAULT_BASE_URL = 'http://127.0.0.1:8317/v1';
const MAX_RESPONSE_CHARS = 2_000_000;
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;

export class ProxyError extends Error {
  constructor(code, message, status = 0) {
    super(message);
    this.name = 'ProxyError';
    this.code = code;
    this.status = status;
  }
}

function safeMessage(value) {
  return String(value ?? '')
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, '[redacted-jwt]')
    .replace(/(authorization|api[-_]?key|token|secret)(\s*[:=]\s*)([^\s,}]+)/gi, '$1$2[redacted]')
    .slice(0, 800);
}

export function getConfig(env = process.env) {
  const baseUrl = String(env.EASYCLIPROXYAPI_BASE_URL || DEFAULT_BASE_URL).trim().replace(/\/+$/, '');
  let parsed;
  try {
    parsed = new URL(baseUrl);
  } catch {
    throw new ProxyError('invalid-base-url', 'EASYCLIPROXYAPI_BASE_URL 不是合法 URL');
  }
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) {
    throw new ProxyError('invalid-base-url', 'EASYCLIPROXYAPI_BASE_URL 仅支持无内嵌凭据的 HTTP/HTTPS 地址');
  }
  const apiKey = String(env.EASYCLIPROXYAPI_API_KEY || '').trim();
  const timeoutMs = Number(env.EASYCLIPROXYAPI_TIMEOUT_MS || 120000);
  return {
    baseUrl,
    apiKey,
    timeoutMs: Number.isFinite(timeoutMs) && timeoutMs >= 1000 && timeoutMs <= 600000 ? timeoutMs : 120000,
  };
}

async function requestJson(config, path, { method = 'GET', body } = {}) {
  if (!config.apiKey) {
    throw new ProxyError('missing-api-key', '缺少 EASYCLIPROXYAPI_API_KEY。请在 Step Code 环境中配置 EasyCLIProxyAPI 的本地 API Key。');
  }
  let response;
  try {
    response = await fetch(`${config.baseUrl}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(config.timeoutMs),
    });
  } catch (error) {
    if (error?.name === 'TimeoutError') {
      throw new ProxyError('upstream-timeout', `EasyCLIProxyAPI 请求超时（${config.timeoutMs}ms）`);
    }
    throw new ProxyError('upstream-unreachable', `无法连接 EasyCLIProxyAPI：${safeMessage(error?.message)}`);
  }
  let raw = '';
  if (response.body?.getReader) {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let receivedBytes = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        receivedBytes += value.byteLength;
        if (receivedBytes > MAX_RESPONSE_BYTES || raw.length + value.byteLength > MAX_RESPONSE_CHARS) {
          await reader.cancel();
          throw new ProxyError('upstream-response-too-large', 'EasyCLIProxyAPI 响应超过 2 MB，已停止读取');
        }
        raw += decoder.decode(value, { stream: true });
      }
      raw += decoder.decode();
    } catch (error) {
      if (error?.name === 'TimeoutError') {
        throw new ProxyError('upstream-timeout', `EasyCLIProxyAPI 请求超时（${config.timeoutMs}ms）`);
      }
      throw error;
    } finally {
      reader.releaseLock();
    }
  } else {
    raw = await response.text();
  }
  if (raw.length > MAX_RESPONSE_CHARS || Buffer.byteLength(raw, 'utf8') > MAX_RESPONSE_BYTES) {
    throw new ProxyError('upstream-response-too-large', 'EasyCLIProxyAPI 响应超过 2 MB，已停止读取');
  }
  let data = null;
  if (raw) {
    try {
      data = JSON.parse(raw);
    } catch {
      data = { raw: safeMessage(raw) };
    }
  }
  if (!response.ok) {
    const message = data?.error?.message || data?.message || data?.raw || `HTTP ${response.status}`;
    throw new ProxyError('upstream-error', safeMessage(message), response.status);
  }
  return data ?? {};
}

export async function proxyStatus(env = process.env) {
  const config = getConfig(env);
  const data = await requestJson(config, '/models');
  const ids = new Set((data?.data ?? []).map((item) => item?.id).filter(Boolean));
  const aliases = listAliases();
  const visible = aliases.filter((item) => ids.has(item.alias));
  const missing = aliases.filter((item) => !ids.has(item.alias)).map((item) => item.alias);
  return {
    status: 'ok',
    baseUrl: config.baseUrl,
    modelCount: ids.size,
    aliasCount: aliases.length,
    visibleAliases: visible.length,
    missingAliases: missing,
  };
}

function validateMessages(messages) {
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > 32) {
    throw new ProxyError('invalid-messages', 'messages 必须包含 1–32 条消息');
  }
  return messages.map((message, index) => {
    const role = String(message?.role ?? '').trim();
    const content = String(message?.content ?? '').trim();
    if (!['system', 'user', 'assistant'].includes(role) || !content) {
      throw new ProxyError('invalid-messages', `messages[${index}] 需要非空 role（system/user/assistant）和 content`);
    }
    if (content.length > 200_000) {
      throw new ProxyError('invalid-messages', `messages[${index}].content 超过 200 KB`);
    }
    return { role, content };
  });
}

export async function proxyChat(args, env = process.env) {
  const alias = resolveAlias(args?.model);
  if (!alias) {
    throw new ProxyError('unknown-alias', `未知模型别名：${String(args?.model ?? '')}。可用别名见 qwenwork_models。`);
  }
  const messages = validateMessages(args?.messages);
  const maxTokens = Number(args?.max_tokens ?? 256);
  if (!Number.isInteger(maxTokens) || maxTokens < 1 || maxTokens > 4096) {
    throw new ProxyError('invalid-max-tokens', 'max_tokens 必须是 1–4096 的整数');
  }
  const temperature = args?.temperature === undefined ? undefined : Number(args.temperature);
  if (temperature !== undefined && (!Number.isFinite(temperature) || temperature < 0 || temperature > 2)) {
    throw new ProxyError('invalid-temperature', 'temperature 必须是 0–2 的数字');
  }
  const config = getConfig(env);
  const payload = {
    model: alias.source,
    messages,
    max_tokens: maxTokens,
    stream: false,
    ...(temperature === undefined ? {} : { temperature }),
  };
  const data = await requestJson(config, '/chat/completions', { method: 'POST', body: payload });
  const choice = data?.choices?.[0];
  return {
    requestedAlias: alias.alias,
    sourceModel: alias.source,
    responseModel: data?.model ?? alias.source,
    content: choice?.message?.content ?? '',
    finishReason: choice?.finish_reason ?? null,
    usage: data?.usage ?? null,
  };
}
