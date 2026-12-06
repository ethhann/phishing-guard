import { Download, FlaskConical } from 'lucide-react';
import { DEMO_SAMPLES } from '../lib/demos';
import { DemoSample } from '../types/analysis';

interface DemoBarProps {
  activeDemoId: string | null;
  onSelectDemo: (demo: DemoSample) => void;
}

export function DemoBar({ activeDemoId, onSelectDemo }: DemoBarProps) {
  const handleDownloadEml = (e: React.MouseEvent, demo: DemoSample) => {
    e.stopPropagation();
    if (!demo.rawEml) return;
    const blob = new Blob([demo.rawEml], { type: 'message/rfc822' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = demo.emlFilename || 'sample.eml';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="rounded-lg border border-[#D0D7DE] bg-white p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <FlaskConical className="h-4 w-4 text-[#57606A]" />
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#57606A]">
            快速載入 Demo 測試樣本（5 組對照情境）
          </h2>
        </div>
        <span className="text-xs text-[#57606A]">點擊即可填入下方表單，測試字元偽裝、.eml 隱藏連結與防誤報</span>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
        {DEMO_SAMPLES.map((demo) => {
          const isActive = activeDemoId === demo.id;
          return (
            <div
              key={demo.id}
              role="button"
              tabIndex={0}
              onClick={() => onSelectDemo(demo)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectDemo(demo);
                }
              }}
              className={`group flex cursor-pointer flex-col justify-between rounded-md border p-3 text-left transition-colors ${
                isActive
                  ? 'border-[#0969DA] bg-[#F0F6FF]'
                  : 'border-[#D0D7DE] bg-[#F6F8FA] hover:border-[#8C959F] hover:bg-white'
              }`}
            >
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-1">
                  <span
                    className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                      demo.id === 'demo-legit-g0v'
                        ? 'border-[#4AC26B] bg-[#DAFBE1] text-[#1A7F37]'
                        : demo.mode === 'eml'
                          ? 'border-[#54AEFF] bg-[#DDF4FF] text-[#0969DA]'
                          : 'border-[#D0D7DE] bg-white text-[#57606A]'
                    }`}
                  >
                    {demo.badge}
                  </span>
                  {demo.rawEml && (
                    <button
                      type="button"
                      title="下載此 .eml 測試檔"
                      onClick={(e) => handleDownloadEml(e, demo)}
                      className="rounded p-1 text-[#57606A] hover:bg-[#EAEEF2] hover:text-[#1F2328]"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                <div className="text-xs font-semibold text-[#1F2328]">{demo.title}</div>
                <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-[#57606A]">
                  {demo.description}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
