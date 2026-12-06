import { Settings, ShieldCheck } from 'lucide-react';
import { ApiSettings } from '../types/analysis';
import { PROVIDER_DEFAULTS } from '../lib/settings';

interface TopBarProps {
  settings: ApiSettings;
  onOpenSettings: () => void;
}

export function TopBar({ settings, onOpenSettings }: TopBarProps) {
  const hasKey = settings.provider === 'custom' || settings.apiKey.trim().length > 0;

  return (
    <header className="border-b border-[#D0D7DE] bg-white">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-md border border-[#D0D7DE] bg-[#F6F8FA] text-[#1F2328]">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-semibold tracking-tight text-[#1F2328]">
                MailShield 鑑識分析台
              </h1>
              <span className="rounded border border-[#D0D7DE] bg-[#F6F8FA] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[#57606A]">
                v1.0
              </span>
            </div>
            <p className="text-xs text-[#57606A]">
              郵件標頭驗證 · URL 網域情資查核 · LLM 社交工程審查
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="hidden items-center gap-2 rounded-md border border-[#D0D7DE] bg-[#F6F8FA] px-2.5 py-1.5 text-xs sm:flex">
            <span
              className={`h-2 w-2 rounded-full ${hasKey ? 'bg-[#1A7F37]' : 'bg-[#CF222E]'}`}
            />
            <span className="font-medium text-[#1F2328]">
              {PROVIDER_DEFAULTS[settings.provider].label.split(' ')[0]}
            </span>
            <span className="text-[#8C959F]">/</span>
            <span className="max-w-[190px] truncate font-mono text-[11px] text-[#57606A]">
              {settings.model}
            </span>
          </div>

          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#D0D7DE] bg-white px-3 py-1.5 text-xs font-medium text-[#1F2328] transition-colors hover:bg-[#F6F8FA]"
          >
            <Settings className="h-3.5 w-3.5 text-[#57606A]" />
            <span>API 金鑰設定</span>
            {!hasKey && (
              <span className="ml-0.5 rounded bg-[#FFEBE9] px-1.5 py-0.5 text-[10px] font-semibold text-[#CF222E]">
                未設定
              </span>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
