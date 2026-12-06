import {
  ApiSettings,
  ExtractedContactOrUrl,
  LlmAnalysisResult,
  LlmCallMeta,
  LookalikeWarning,
} from '../types/analysis';
import { PROVIDER_DEFAULTS } from './settings';

export const OPENROUTER_CATALOG_URL = 'https://openrouter.ai/api/v1/models';

// Script-tested on 2026-11-28 with three minimal JSON requests per direct model.
export const BUILTIN_FREE_TEXT_MODELS = [
  'particle-ai/particle-1:free',
  'nvidia/nemotron-3-ultra-550b-a55b:free',
];

const OPENROUTER_FALLBACK_ROUTER = 'openrouter/free';
export const OPENROUTER_FREE_MODEL_LABELS: Record<string, string> = {
  'baidu/ernie-5.5-flash-preview:free': 'ERNIE 5.5 Flash · 280B total / 14B active',
  'google/gemma-4-31b-it:free': 'Gemma 4 31B · dense 30.7B',
  'google/gemma-4-26b-a4b-it:free': 'Gemma 4 26B · 25.2B total / 3.8B active',
  'nvidia/nemotron-3.5-lightning:free': 'Nemotron 3.5 Lightning · 30B total / 3B active',
  'nvidia/nemotron-3.5-super-vl:free': 'Nemotron 3.5 Super VL · 120B total / 12B active',
  'nvidia/nemotron-3-ultra-550b-a55b:free': 'Nemotron 3 Ultra ? 550B total / 55B active ? tested fallback',
  'particle-ai/particle-1:free': 'Particle-1 ? 1M context ? tested default',
  'openrouter/free': 'OpenRouter 自動路由 · 每次可能選到不同大小的模型',
};

const MAX_AUTO_FALLBACK_MODELS = 3;
const MODEL_REQUEST_TIMEOUT_MS = 30_000;
const MODEL_CATALOG_CACHE_MS = 60 * 60 * 1000;
let cachedFreeTextModels: string[] | null = null;
let freeTextModelsFetchedAt = 0;

const COOLDOWN_MS = 120_000;
const MAX_WAIT_MS = 65_000;
const RETRIES_PER_MODEL = 0;

const modelCooldowns = new Map<string, number>();

export class LlmApiError extends Error {
  status: number;
  source: string;
  waitMs: number;

  constructor(status: number, message: string, source = '', waitMs = 0) {
    super(message || (status ? 'HTTP ' + status : '連線或回應異常'));
    this.status = status;
    this.source = source;
    this.waitMs = waitMs;
  }
}

export async function fetchOpenRouterFreeModels(): Promise<string[]> {
  if (cachedFreeTextModels && Date.now() - freeTextModelsFetchedAt < MODEL_CATALOG_CACHE_MS) {
    return [...cachedFreeTextModels];
  }

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 8_000);
  try {
    const resp = await fetch(OPENROUTER_CATALOG_URL, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!resp.ok) return BUILTIN_FREE_TEXT_MODELS;
    const json = (await resp.json()) as {
      data?: Array<{
        id?: string;
        endpoints?: string[];
        architecture?: { input_modalities?: string[]; output_modalities?: string[] };
        pricing?: Record<string, string | number>;
      }>;
    };

    const found = new Set<string>();
    for (const item of json.data || []) {
      const id = item.id || '';
      if (!id.endsWith(':free')) continue;
      if (!item.endpoints?.includes('/api/v1/chat/completions')) continue;
      const inputs = item.architecture?.input_modalities || [];
      const outputs = item.architecture?.output_modalities || [];
      if (!inputs.includes('text') || !outputs.includes('text')) continue;
      const pricing = item.pricing || {};
      if (Number(pricing.prompt) !== 0 || Number(pricing.completion) !== 0) continue;
      found.add(id);
    }

    if (found.size === 0) return BUILTIN_FREE_TEXT_MODELS;
    const preferred = BUILTIN_FREE_TEXT_MODELS.filter((m) => found.has(m));
    const others = Array.from(found)
      .filter((m) => !BUILTIN_FREE_TEXT_MODELS.includes(m))
      .sort();
    cachedFreeTextModels = [...preferred, ...others];
    freeTextModelsFetchedAt = Date.now();
    return [...cachedFreeTextModels];
  } catch {
    return BUILTIN_FREE_TEXT_MODELS;
  } finally {
    window.clearTimeout(timeoutId);
  }
}

function parseRetryDelayMs(headers: Headers): number {
  let maxDelay = 0;
  const retryAfter = headers.get('Retry-After');
  if (retryAfter) {
    const sec = Number(retryAfter);
    if (!Number.isNaN(sec)) {
      maxDelay = Math.max(maxDelay, sec * 1000);
    } else {
      const targetTime = Date.parse(retryAfter);
      if (!Number.isNaN(targetTime)) {
        maxDelay = Math.max(maxDelay, targetTime - Date.now());
      }
    }
  }

  const reset = headers.get('X-RateLimit-Reset');
  if (reset) {
    let epoch = Number(reset);
    if (!Number.isNaN(epoch)) {
      if (epoch < 1e11) epoch *= 1000;
      maxDelay = Math.max(maxDelay, epoch - Date.now());
    }
  }

  return Math.max(0, maxDelay);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function extractJsonText(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fenced && fenced[1]) {
    return fenced[1].trim();
  }
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

export function normalizeLlmResult(rawText: string): LlmAnalysisResult {
  const jsonSlice = extractJsonText(rawText);
  const parsed = JSON.parse(jsonSlice) as Record<string, unknown>;

  const validCategories = new Set([
    'url',
    'obfuscated_url',
    'line_id',
    'phone',
    'crypto_wallet',
    'email',
    'other',
  ]);

  const rawContacts = Array.isArray(parsed.urlsAndContacts) ? parsed.urlsAndContacts : [];
  const urlsAndContacts: ExtractedContactOrUrl[] = rawContacts
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => {
      const cat = String(item.category || 'other');
      return {
        value: String(item.value || '').trim(),
        category: (validCategories.has(cat) ? cat : 'other') as ExtractedContactOrUrl['category'],
        note: String(item.note || '').trim(),
      };
    })
    .filter((item) => item.value.length > 0);

  const rawLookalikes = Array.isArray(parsed.lookalikeAnalysis) ? parsed.lookalikeAnalysis : [];
  const lookalikeAnalysis: LookalikeWarning[] = rawLookalikes
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => ({
      suspect: String(item.suspect || '').trim(),
      impersonating: String(item.impersonating || '').trim(),
      reason: String(item.reason || '').trim(),
    }))
    .filter((item) => item.suspect.length > 0);

  const rawTactics = Array.isArray(parsed.socialEngineeringTactics)
    ? parsed.socialEngineeringTactics
    : [];
  const socialEngineeringTactics = rawTactics.map((t) => String(t).trim()).filter(Boolean);

  const rawActions = Array.isArray(parsed.recommendedActions) ? parsed.recommendedActions : [];
  const recommendedActions = rawActions.map((a) => String(a).trim()).filter(Boolean);

  const scoreNum = Number(parsed.llmRiskScore);
  const llmRiskScore = Number.isFinite(scoreNum)
    ? Math.min(100, Math.max(0, Math.round(scoreNum)))
    : 50;

  const rawLevel = String(parsed.riskLevel || '').toUpperCase();
  const riskLevel: LlmAnalysisResult['riskLevel'] =
    rawLevel === 'HIGH' || rawLevel === 'MEDIUM' || rawLevel === 'LOW'
      ? rawLevel
      : llmRiskScore >= 70
        ? 'HIGH'
        : llmRiskScore >= 35
          ? 'MEDIUM'
          : 'LOW';

  return {
    extractedSender: String(parsed.extractedSender || '').trim(),
    extractedSubject: String(parsed.extractedSubject || '').trim(),
    urlsAndContacts,
    lookalikeAnalysis,
    socialEngineeringTactics,
    promptInjectionDetected: Boolean(parsed.promptInjectionDetected),
    promptInjectionEvidence: String(parsed.promptInjectionEvidence || '').trim(),
    llmRiskScore,
    riskLevel,
    summaryForUser:
      String(parsed.summaryForUser || '').trim() || '模型已完成分析，請檢視下方細項報告。',
    recommendedActions:
      recommendedActions.length > 0
        ? recommendedActions
        : ['請勿直接點擊信中連結，改從官方 App 或自行輸入官方網址核實。'],
  };
}

async function callChatOnce(params: {
  endpoint: string;
  apiKey: string;
  model: string;
  systemPrompt: string;
  userPrompt: string;
  isOpenRouter: boolean;
}): Promise<{
  answer: string;
  actualModel: string;
  providerName?: string;
  promptTokens?: number;
  completionTokens?: number;
}> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (params.apiKey) {
    headers['Authorization'] = `Bearer ${params.apiKey}`;
  }
  if (params.isOpenRouter) {
    headers['HTTP-Referer'] = window.location.origin;
    headers['X-Title'] = 'MailShield Phishing Forensics';
  }

  const body: Record<string, unknown> = {
    model: params.model,
    messages: [
      { role: 'system', content: params.systemPrompt },
      { role: 'user', content: params.userPrompt },
    ],
    temperature: 0.1,
    max_tokens: 2048,
    stream: false,
  };
  if (params.isOpenRouter) {
    body.provider = { allow_fallbacks: true };
  }

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), MODEL_REQUEST_TIMEOUT_MS);
  let resp: Response;
  try {
    resp = await fetch(params.endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch {
    if (controller.signal.aborted) {
      throw new LlmApiError(408, '模型回應超過 30 秒，已略過並嘗試下一個候選模型。');
    }
    throw new LlmApiError(0, '無法連線至 LLM API，請檢查網路或端點網址。');
  } finally {
    window.clearTimeout(timeoutId);
  }

  let result: Record<string, unknown> = {};
  try {
    result = (await resp.json()) as Record<string, unknown>;
  } catch {
    result = {};
  }

  if (!resp.ok || result.error) {
    const errObj = (result.error && typeof result.error === 'object' ? result.error : {}) as Record<
      string,
      unknown
    >;
    const meta = (errObj.metadata && typeof errObj.metadata === 'object'
      ? errObj.metadata
      : {}) as Record<string, unknown>;
    const status = resp.ok ? Number(errObj.code || 503) : resp.status;
    throw new LlmApiError(
      status,
      String(errObj.message || `HTTP ${status}`),
      String(meta.limit_source || ''),
      parseRetryDelayMs(resp.headers)
    );
  }

  const choices = Array.isArray(result.choices) ? result.choices : [];
  if (choices.length === 0) {
    throw new LlmApiError(503, '模型未回傳有效選項。');
  }

  const first = choices[0] as Record<string, unknown>;
  if (first.error) {
    throw new LlmApiError(503, '上游模型供應商回傳錯誤。');
  }

  const message = (first.message && typeof first.message === 'object'
    ? first.message
    : {}) as Record<string, unknown>;
  const content = message.content;
  if (typeof content !== 'string' || !content.trim()) {
    throw new LlmApiError(503, '模型回傳內容為空。');
  }

  const usage = (result.usage && typeof result.usage === 'object' ? result.usage : {}) as Record<
    string,
    unknown
  >;

  return {
    answer: content,
    actualModel: typeof result.model === 'string' ? result.model : params.model,
    providerName: typeof result.provider === 'string' ? result.provider : undefined,
    promptTokens: typeof usage.prompt_tokens === 'number' ? usage.prompt_tokens : undefined,
    completionTokens: typeof usage.completion_tokens === 'number' ? usage.completion_tokens : undefined,
  };
}

export async function analyzeWithLlm(params: {
  settings: ApiSettings;
  systemPrompt: string;
  userPrompt: string;
  onStatus?: (message: string) => void;
}): Promise<{
  parsed: LlmAnalysisResult;
  rawText: string;
  meta: LlmCallMeta;
}> {
  const { settings, systemPrompt, userPrompt, onStatus } = params;
  const start = performance.now();

  if (settings.provider !== 'custom' && !settings.apiKey.trim()) {
    throw new Error('尚未填入 API Key，請點選右上角「API 設定」輸入金鑰。');
  }

  const endpoint =
    settings.provider === 'custom'
      ? settings.customBaseUrl.trim()
      : PROVIDER_DEFAULTS[settings.provider].baseUrl;

  if (!endpoint) {
    throw new Error('請在「API 設定」中填入有效的 API 端點網址。');
  }

  const isOpenRouter = settings.provider === 'openrouter';
  let candidates = [settings.model.trim() || PROVIDER_DEFAULTS[settings.provider].defaultModel];

  if (isOpenRouter) {
    if (settings.openrouterFreeOnly) {
      for (const m of candidates) {
        if (!m.endsWith(':free') && m !== 'openrouter/free') {
          throw new Error('已啟用「僅限免費模型保護」：OpenRouter 模型 ID 必須為 :free 或 openrouter/free。');
        }
      }
    }

    if (settings.openrouterAutoFallback) {
      onStatus?.('正在同步 OpenRouter 免費模型清單...');
      const catalog = await fetchOpenRouterFreeModels();
      const filteredCatalog = settings.openrouterFreeOnly
        ? catalog.filter((m) => m.endsWith(':free') || m === 'openrouter/free')
        : catalog;
      const preferredAvailable = BUILTIN_FREE_TEXT_MODELS.filter((model) =>
        filteredCatalog.includes(model)
      );
      candidates = Array.from(
        new Set([candidates[0], ...preferredAvailable, OPENROUTER_FALLBACK_ROUTER])
      ).slice(0, MAX_AUTO_FALLBACK_MODELS);
    }
  }

  let attempts = 0;
  let lastFailure = '';
  const skippedForCooldown: string[] = [];

  for (const candidate of candidates) {
    const cooldownUntil = modelCooldowns.get(candidate) || 0;
    if (isOpenRouter && settings.openrouterAutoFallback && cooldownUntil > Date.now()) {
      skippedForCooldown.push(candidate);
      continue;
    }

    if (candidate !== candidates[0]) {
      onStatus?.(`免費模型備援切換至：${candidate}`);
    } else {
      onStatus?.(`正在呼叫模型進行語意鑑識（${candidate}）...`);
    }

    for (let attempt = 0; attempt <= RETRIES_PER_MODEL; attempt++) {
      attempts += 1;
      try {
        const res = await callChatOnce({
          endpoint,
          apiKey: settings.apiKey.trim(),
          model: candidate,
          systemPrompt,
          userPrompt,
          isOpenRouter,
        });

        // 若格式未完全照 JSON，嘗試解析，解析失敗時在備援模式下改試下一個模型
        const parsed = normalizeLlmResult(res.answer);

        return {
          parsed,
          rawText: res.answer,
          meta: {
            provider: settings.provider,
            modelRequested: candidates[0],
            modelActual: res.actualModel,
            elapsedMs: Math.round(performance.now() - start),
            attempts,
            promptTokens: res.promptTokens,
            completionTokens: res.completionTokens,
            providerName: res.providerName,
            fallbackUsed: candidate !== candidates[0],
          },
        };
      } catch (err) {
        if (err instanceof LlmApiError) {
          lastFailure = `${candidate}: ${err.message}`;
          const text = `${err.source} ${err.message}`.toLowerCase();
          if (err.status === 401 || err.status === 403) {
            throw new Error('API Key 無效或權限不足，請檢查設定。');
          }
          if (err.status === 402) {
            throw new Error('帳號額度不足；為避免產生費用，已停止切換模型。');
          }
          if (
            err.status === 429 &&
            (text.includes('daily') ||
              text.includes('per day') ||
              text.includes('requests/day') ||
              text.includes('per_day'))
          ) {
            throw new Error('OpenRouter 免費每日額度已達上限，請待重置或改用其他 API Key。');
          }

          const isSharedMinuteLimit =
            err.status === 429 &&
            (text.includes('openrouter_free_tier') ||
              text.includes('per minute') ||
              text.includes('per-minute'));
          if (isSharedMinuteLimit) {
            const delayMs = Math.max(err.waitMs + 1000, err.waitMs ? 0 : 15000);
            modelCooldowns.set(candidate, Date.now() + Math.max(COOLDOWN_MS, delayMs));
            onStatus?.(`模型 ${candidate} 觸發免費共用限流，跳過並自動嘗試下一個模型...`);
            break;
          }

          const retryable = [0, 404, 408, 429, 500, 502, 503, 504].includes(err.status);
          if (!retryable) {
            throw new Error(`API 請求錯誤（HTTP ${err.status}）：${err.message}`);
          }

          const delayMs = Math.max(
            err.waitMs ? err.waitMs + 1000 : 0,
            Math.pow(2, attempt + 1) * 1000 + Math.random() * 600
          );
          if (attempt < RETRIES_PER_MODEL && delayMs <= MAX_WAIT_MS && err.status !== 404) {
            onStatus?.(`${candidate} 暫時忙碌，${Math.ceil(delayMs / 1000)} 秒後自動重試...`);
            await sleep(delayMs);
            continue;
          }

          modelCooldowns.set(candidate, Date.now() + Math.max(COOLDOWN_MS, err.waitMs));
          break;
        }

        // JSON 解析失敗（例如免費模型沒照格式回傳）
        lastFailure = `${candidate}: 回覆格式不是有效 JSON`;
        if (attempt < RETRIES_PER_MODEL) {
          onStatus?.(`${candidate} 輸出格式非標準 JSON，重試一次...`);
          continue;
        }
        modelCooldowns.set(candidate, Date.now() + COOLDOWN_MS);
        break;
      }
    }
  }

  const message =
    isOpenRouter && settings.openrouterAutoFallback
      ? '目前可用的免費模型都無法完成分析；請稍候再試，或手動指定其他模型／供應商。'
      : '指定模型暫時無法取得有效回應，請切換模型或開啟自動免費備援。';
  const cooldownNote =
    skippedForCooldown.length > 0
      ? ` 暫時冷卻中的模型：${skippedForCooldown.join('、')}。`
      : '';
  const failureNote = lastFailure ? ` 最近錯誤：${lastFailure}` : '';
  throw new Error(`${message}${cooldownNote}${failureNote}`);
}
