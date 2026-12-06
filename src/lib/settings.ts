import { ApiSettings, LlmProvider } from '../types/analysis';

const STORAGE_KEY_LOCAL = 'mailshield_api_settings_v1';
const STORAGE_KEY_SESSION = 'mailshield_api_settings_session_v1';

export const PROVIDER_DEFAULTS: Record<
  LlmProvider,
  { label: string; baseUrl: string; defaultModel: string; placeholder: string; keyHint: string }
> = {
  openrouter: {
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1/chat/completions',
    defaultModel: 'particle-ai/particle-1:free',
    placeholder: 'sk-or-v1-...',
    keyHint: '可至 openrouter.ai/keys 免費申請，支援 :free 免費模型自動備援',
  },
  openai: {
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1/chat/completions',
    defaultModel: 'gpt-4o-mini',
    placeholder: 'sk-...',
    keyHint: '官方 OpenAI API Key（需計費額度）',
  },
  gemini: {
    label: 'Google Gemini (OpenAI 相容)',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
    defaultModel: 'gemini-2.5-flash',
    placeholder: 'AIza...',
    keyHint: 'Google AI Studio 申請之 Gemini API Key',
  },
  custom: {
    label: '自訂 OpenAI 相容端點 (Ollama / vLLM)',
    baseUrl: 'http://localhost:11434/v1/chat/completions',
    defaultModel: 'llama3.1',
    placeholder: '可選填或留空（視端點而定）',
    keyHint: '支援任何相容 /v1/chat/completions 之本地或自架端點',
  },
};

export function getDevOpenRouterKey(): string {
  // 僅在本機開發模式 (npm run dev) 讀取 .env.local；npm run build 建置時 Vite 會自動剔除此分支。
  if (import.meta.env.DEV) {
    return (import.meta.env.VITE_DEV_OPENROUTER_KEY || '').trim();
  }
  return '';
}

export function getDefaultSettings(): ApiSettings {
  const devKey = getDevOpenRouterKey();
  return {
    provider: 'openrouter',
    apiKey: devKey,
    model: PROVIDER_DEFAULTS.openrouter.defaultModel,
    customBaseUrl: PROVIDER_DEFAULTS.custom.baseUrl,
    openrouterAutoFallback: true,
    openrouterFreeOnly: true,
    storageMode: 'session',
  };
}

export function loadApiSettings(): ApiSettings {
  const defaults = getDefaultSettings();
  try {
    const rawSession = sessionStorage.getItem(STORAGE_KEY_SESSION);
    const rawLocal = localStorage.getItem(STORAGE_KEY_LOCAL);
    const raw = rawSession || rawLocal;
    if (!raw) return defaults;

    const parsed = JSON.parse(raw) as Partial<ApiSettings>;
    const provider: LlmProvider =
      parsed.provider && parsed.provider in PROVIDER_DEFAULTS ? parsed.provider : 'openrouter';

    const resolvedKey =
      typeof parsed.apiKey === 'string' && parsed.apiKey.trim().length > 0
        ? parsed.apiKey.trim()
        : provider === 'openrouter'
          ? defaults.apiKey
          : '';
    const storedModel = typeof parsed.model === 'string' ? parsed.model.trim() : '';
    const wasPreviousOpenRouterDefault =
      provider === 'openrouter' &&
      (storedModel === 'baidu/ernie-5.5-flash-preview:free' ||
        storedModel === 'nvidia/nemotron-3-ultra-550b-a55b:free');

    return {
      provider,
      apiKey: resolvedKey,
      model:
        !storedModel || wasPreviousOpenRouterDefault
          ? PROVIDER_DEFAULTS[provider].defaultModel
          : storedModel,
      customBaseUrl:
        typeof parsed.customBaseUrl === 'string' && parsed.customBaseUrl.trim().length > 0
          ? parsed.customBaseUrl.trim()
          : PROVIDER_DEFAULTS.custom.baseUrl,
      openrouterAutoFallback:
        typeof parsed.openrouterAutoFallback === 'boolean' ? parsed.openrouterAutoFallback : true,
      openrouterFreeOnly:
        typeof parsed.openrouterFreeOnly === 'boolean' ? parsed.openrouterFreeOnly : true,
      storageMode: parsed.storageMode === 'local' ? 'local' : 'session',
    };
  } catch {
    return defaults;
  }
}

export function saveApiSettings(settings: ApiSettings): void {
  try {
    sessionStorage.removeItem(STORAGE_KEY_SESSION);
    localStorage.removeItem(STORAGE_KEY_LOCAL);
    const payload = JSON.stringify(settings);
    if (settings.storageMode === 'local') {
      localStorage.setItem(STORAGE_KEY_LOCAL, payload);
    } else {
      sessionStorage.setItem(STORAGE_KEY_SESSION, payload);
    }
  } catch {
    // 忽略隱私模式或儲存限制例外
  }
}

export function clearSavedApiSettings(): ApiSettings {
  try {
    sessionStorage.removeItem(STORAGE_KEY_SESSION);
    localStorage.removeItem(STORAGE_KEY_LOCAL);
  } catch {
    // ignore
  }
  return getDefaultSettings();
}
