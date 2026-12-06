import { Eye, EyeOff, RefreshCw, RotateCcw, ShieldAlert, X } from 'lucide-react';
import { useState } from 'react';
import {
  BUILTIN_FREE_TEXT_MODELS,
  fetchOpenRouterFreeModels,
  OPENROUTER_FREE_MODEL_LABELS,
} from '../lib/llmClient';
import { clearSavedApiSettings, PROVIDER_DEFAULTS } from '../lib/settings';
import { ApiSettings, LlmProvider } from '../types/analysis';

interface SettingsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  settings: ApiSettings;
  onSave: (next: ApiSettings) => void;
}

export function SettingsDrawer({ isOpen, onClose, settings, onSave }: SettingsDrawerProps) {
  const [draft, setDraft] = useState<ApiSettings>(settings);
  const [showKey, setShowKey] = useState(false);
  const [freeModels, setFreeModels] = useState<string[]>(BUILTIN_FREE_TEXT_MODELS);
  const [loadingModels, setLoadingModels] = useState(false);

  if (!isOpen) return null;

  const handleProviderChange = (provider: LlmProvider) => {
    setDraft((prev) => ({
      ...prev,
      provider,
      model: PROVIDER_DEFAULTS[provider].defaultModel,
    }));
  };

  const handleRefreshFreeModels = async () => {
    setLoadingModels(true);
    try {
      const list = await fetchOpenRouterFreeModels();
      setFreeModels(list);
    } finally {
      setLoadingModels(false);
    }
  };

  const handleApply = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(draft);
    onClose();
  };

  const handleReset = () => {
    const reset = clearSavedApiSettings();
    setDraft(reset);
    onSave(reset);
  };

  const providerInfo = PROVIDER_DEFAULTS[draft.provider];

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/35">
      <div className="flex h-full w-full max-w-md flex-col border-l border-[#D0D7DE] bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-[#D0D7DE] px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-[#1F2328]">API 金鑰與模型設定</h2>
            <p className="text-xs text-[#57606A]">
              純前端 BYOK 架構：金鑰僅存於您的瀏覽器，不會上傳至任何第三方伺服器
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-[#57606A] hover:bg-[#F6F8FA] hover:text-[#1F2328]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleApply} className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          {/* Provider */}
          <div>
            <label className="mb-1.5 block font-semibold text-[#1F2328]">AI 模型供應商</label>
            <div className="grid grid-cols-2 gap-2">
              {(Object.keys(PROVIDER_DEFAULTS) as LlmProvider[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => handleProviderChange(p)}
                  className={`rounded-md border px-3 py-2 text-left font-medium transition-colors ${
                    draft.provider === p
                      ? 'border-[#0969DA] bg-[#F0F6FF] text-[#0969DA]'
                      : 'border-[#D0D7DE] bg-[#F6F8FA] text-[#1F2328] hover:bg-white'
                  }`}
                >
                  {PROVIDER_DEFAULTS[p].label.split(' ')[0]}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-[11px] text-[#57606A]">{providerInfo.keyHint}</p>
          </div>

          {/* API Key */}
          <div>
            <label className="mb-1 block font-semibold text-[#1F2328]">API Key</label>
            <div className="relative">
              <input
                type={showKey ? 'text' : 'password'}
                value={draft.apiKey}
                onChange={(e) => setDraft({ ...draft, apiKey: e.target.value })}
                placeholder={providerInfo.placeholder}
                className="w-full rounded-md border border-[#D0D7DE] bg-[#F6F8FA] py-2 pl-3 pr-9 font-mono text-xs text-[#1F2328] focus:border-[#0969DA] focus:bg-white focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowKey((v) => !v)}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[#57606A] hover:text-[#1F2328]"
              >
                {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {/* Custom Base URL */}
          {draft.provider === 'custom' && (
            <div>
              <label className="mb-1 block font-semibold text-[#1F2328]">
                端點網址 (Chat Completions URL)
              </label>
              <input
                type="url"
                value={draft.customBaseUrl}
                onChange={(e) => setDraft({ ...draft, customBaseUrl: e.target.value })}
                placeholder="http://localhost:11434/v1/chat/completions"
                className="w-full rounded-md border border-[#D0D7DE] bg-[#F6F8FA] px-3 py-2 font-mono text-xs text-[#1F2328] focus:border-[#0969DA] focus:bg-white focus:outline-none"
              />
            </div>
          )}

          {/* Model ID */}
          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="font-semibold text-[#1F2328]">模型 ID (Model)</label>
              {draft.provider === 'openrouter' && (
                <button
                  type="button"
                  onClick={handleRefreshFreeModels}
                  disabled={loadingModels}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0969DA] hover:underline disabled:opacity-50"
                >
                  <RefreshCw className={`h-3 w-3 ${loadingModels ? 'animate-spin' : ''}`} />
                  <span>同步官方 :free 清單</span>
                </button>
              )}
            </div>
            <input
              type="text"
              value={draft.model}
              onChange={(e) => setDraft({ ...draft, model: e.target.value })}
              className="w-full rounded-md border border-[#D0D7DE] bg-[#F6F8FA] px-3 py-2 font-mono text-xs text-[#1F2328] focus:border-[#0969DA] focus:bg-white focus:outline-none"
            />
            {draft.provider === 'openrouter' && (
              <select
                value=""
                onChange={(e) => {
                  if (e.target.value) setDraft({ ...draft, model: e.target.value });
                }}
                className="mt-2 w-full rounded-md border border-[#D0D7DE] bg-white px-2.5 py-1.5 font-mono text-[11px] text-[#1F2328]"
              >
                <option value="">-- 選擇免費模型（{freeModels.length} 個可選文字模型） --</option>
                <option value="openrouter/free">{OPENROUTER_FREE_MODEL_LABELS['openrouter/free']}</option>
                {freeModels.map((m) => (
                  <option key={m} value={m}>
                    {OPENROUTER_FREE_MODEL_LABELS[m] || m}
                  </option>
                ))}
              </select>
            )}
            {draft.provider === 'openrouter' && (
              <p className="mt-1.5 text-[11px] leading-relaxed text-[#57606A]">
                Particle-1 is the tested default; automatic fallback order: Nemotron 550B A55B, then OpenRouter free router. Up to 30 seconds per call and 3 candidates; sync the catalog to choose other models.
              </p>
            )}
          </div>

          {/* OpenRouter Safeguards */}
          {draft.provider === 'openrouter' && (
            <div className="space-y-2.5 rounded-md border border-[#D0D7DE] bg-[#F6F8FA] p-3">
              <div className="font-semibold text-[#1F2328]">OpenRouter 免費額度與備援機制</div>
              <label className="flex cursor-pointer items-start gap-2">
                <input
                  type="checkbox"
                  checked={draft.openrouterAutoFallback}
                  onChange={(e) =>
                    setDraft({ ...draft, openrouterAutoFallback: e.target.checked })
                  }
                  className="mt-0.5 rounded border-[#D0D7DE]"
                />
                <span className="text-[11px] leading-relaxed text-[#57606A]">
                  <strong>自動免費模型備援</strong>：單一模型限流或忙碌時，自動冷卻並切換下一個可用 :free 模型（做 Benchmark 實驗時可關閉以固定模型）
                </span>
              </label>
              <label className="flex cursor-pointer items-start gap-2">
                <input
                  type="checkbox"
                  checked={draft.openrouterFreeOnly}
                  onChange={(e) => setDraft({ ...draft, openrouterFreeOnly: e.target.checked })}
                  className="mt-0.5 rounded border-[#D0D7DE]"
                />
                <span className="text-[11px] leading-relaxed text-[#57606A]">
                  <strong>嚴格鎖定僅限免費模型</strong>：拒絕呼叫非 <code className="font-mono">:free</code> 模型，防止誤扣帳戶餘額
                </span>
              </label>
            </div>
          )}

          {/* Storage Mode */}
          <div className="rounded-md border border-[#D0D7DE] bg-[#F6F8FA] p-3">
            <div className="mb-1.5 font-semibold text-[#1F2328]">瀏覽器金鑰保存方式</div>
            <div className="space-y-1.5 text-[11px] text-[#57606A]">
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="radio"
                  name="storageMode"
                  checked={draft.storageMode === 'session'}
                  onChange={() => setDraft({ ...draft, storageMode: 'session' })}
                />
                <span>僅本次分頁有效（sessionStorage，關閉分頁即清除，最安全）</span>
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="radio"
                  name="storageMode"
                  checked={draft.storageMode === 'local'}
                  onChange={() => setDraft({ ...draft, storageMode: 'local' })}
                />
                <span>記住在此裝置（localStorage，下次開啟免重填）</span>
              </label>
            </div>
          </div>

          <div className="flex items-start gap-2 rounded-md border border-[#D4A72C] bg-[#FFF8C5] p-3 text-[11px] text-[#9A6700]">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              注意：請勿將個人付費 Key 直接寫死在公開 GitHub 原始碼中。於 GitHub Pages 上使用時，訪客皆需自行填入自己的金鑰。
            </span>
          </div>

          <div className="flex items-center justify-between border-t border-[#D0D7DE] pt-4">
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1 rounded-md border border-[#D0D7DE] px-3 py-1.5 text-xs font-medium text-[#57606A] hover:bg-[#F6F8FA]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>清除恢復預設</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-md border border-[#D0D7DE] px-3 py-1.5 text-xs font-medium text-[#1F2328] hover:bg-[#F6F8FA]"
              >
                取消
              </button>
              <button
                type="submit"
                className="rounded-md bg-[#1F2328] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#32383F]"
              >
                儲存設定
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
