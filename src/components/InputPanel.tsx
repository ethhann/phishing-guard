import { FileCode2, FileText, Play, Trash2, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { InputMode, PipelineProgress, PipelineStepId } from '../types/analysis';

interface InputPanelProps {
  mode: InputMode;
  onModeChange: (mode: InputMode) => void;
  senderInput: string;
  onSenderChange: (val: string) => void;
  subjectInput: string;
  onSubjectChange: (val: string) => void;
  bodyInput: string;
  onBodyChange: (val: string) => void;
  emlFilename: string | null;
  emlSize: number | null;
  onEmlFileSelected: (file: File) => void;
  onClearEml: () => void;
  onRunAnalysis: () => void;
  isAnalyzing: boolean;
  progress: PipelineProgress;
}

const STEPS: Array<{ id: PipelineStepId; label: string }> = [
  { id: 'parse', label: '1. 拆解結構與連結' },
  { id: 'llm', label: '2. LLM 語意與字元檢查' },
  { id: 'verify', label: '3. RDAP / DNS / 黑名單查核' },
  { id: 'score', label: '4. 彙整風險評分' },
];

export function InputPanel({
  mode,
  onModeChange,
  senderInput,
  onSenderChange,
  subjectInput,
  onSubjectChange,
  bodyInput,
  onBodyChange,
  emlFilename,
  emlSize,
  onEmlFileSelected,
  onClearEml,
  onRunAnalysis,
  isAnalyzing,
  progress,
}: InputPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) onEmlFileSelected(file);
  };

  return (
    <section className="rounded-lg border border-[#D0D7DE] bg-white">
      {/* Mode Switch Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D0D7DE] bg-[#F6F8FA] px-4 py-2.5">
        <div className="flex items-center gap-1 rounded-md border border-[#D0D7DE] bg-white p-0.5">
          <button
            type="button"
            onClick={() => onModeChange('text')}
            className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium transition-colors ${
              mode === 'text'
                ? 'bg-[#1F2328] text-white'
                : 'text-[#57606A] hover:text-[#1F2328]'
            }`}
          >
            <FileText className="h-3.5 w-3.5" />
            <span>純文字快速檢查</span>
          </button>
          <button
            type="button"
            onClick={() => onModeChange('eml')}
            className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium transition-colors ${
              mode === 'eml'
                ? 'bg-[#1F2328] text-white'
                : 'text-[#57606A] hover:text-[#1F2328]'
            }`}
          >
            <FileCode2 className="h-3.5 w-3.5" />
            <span>上傳 .eml 原始檔（完整鑑識）</span>
          </button>
        </div>

        <span className="text-xs text-[#57606A]">
          {mode === 'eml'
            ? '郵件會在瀏覽器解析；AI 分析時內容會傳給所選模型，網址與網域會送外部查核。請勿上傳敏感信件。'
            : '貼上內容會傳給所選模型分析，網址與網域會送外部查核。請勿貼敏感信件；缺少標頭時會標註限制。'}
        </span>
      </div>

      {/* Mode Content */}
      <div className="p-4">
        {mode === 'text' ? (
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#1F2328]">
                  寄件者資訊（選填，可貼名稱 + Email）
                </label>
                <input
                  type="text"
                  value={senderInput}
                  onChange={(e) => onSenderChange(e.target.value)}
                  placeholder="例如：財政部退稅通知 <refund@g0v-govtw-refund.com>"
                  className="w-full rounded-md border border-[#D0D7DE] bg-[#F6F8FA] px-3 py-2 font-mono text-xs text-[#1F2328] placeholder-[#8C959F] focus:border-[#0969DA] focus:bg-white focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#1F2328]">
                  信件主旨（選填）
                </label>
                <input
                  type="text"
                  value={subjectInput}
                  onChange={(e) => onSubjectChange(e.target.value)}
                  placeholder="例如：【緊急】帳戶異常登入驗證通知"
                  className="w-full rounded-md border border-[#D0D7DE] bg-[#F6F8FA] px-3 py-2 text-xs text-[#1F2328] placeholder-[#8C959F] focus:border-[#0969DA] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#1F2328]">
                信件內文（支援直接貼上含網址、LINE ID、或整段郵件文字）
              </label>
              <textarea
                rows={7}
                value={bodyInput}
                onChange={(e) => onBodyChange(e.target.value)}
                placeholder="請貼上可疑信件內文..."
                className="w-full rounded-md border border-[#D0D7DE] bg-[#F6F8FA] p-3 font-mono text-xs leading-relaxed text-[#1F2328] placeholder-[#8C959F] focus:border-[#0969DA] focus:bg-white focus:outline-none"
              />
            </div>
          </div>
        ) : (
          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".eml,message/rfc822"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onEmlFileSelected(file);
                e.target.value = '';
              }}
            />

            {emlFilename ? (
              <div className="flex items-center justify-between rounded-md border border-[#54AEFF] bg-[#F0F6FF] p-4">
                <div className="flex items-center gap-3">
                  <FileCode2 className="h-6 w-6 text-[#0969DA]" />
                  <div>
                    <div className="font-mono text-sm font-semibold text-[#1F2328]">
                      {emlFilename}
                    </div>
                    <div className="text-xs text-[#57606A]">
                      檔案大小：{emlSize ? `${(emlSize / 1024).toFixed(1)} KB` : '未知'} · 已就緒可執行標頭與連結鑑識
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onClearEml}
                  className="inline-flex items-center gap-1 rounded-md border border-[#D0D7DE] bg-white px-2.5 py-1.5 text-xs font-medium text-[#CF222E] hover:bg-[#FFEBE9]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>移除檔案</span>
                </button>
              </div>
            ) : (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`flex cursor-pointer flex-col items-center justify-center rounded-md border border-dashed px-6 py-10 text-center transition-colors ${
                  isDragging
                    ? 'border-[#0969DA] bg-[#F0F6FF]'
                    : 'border-[#D0D7DE] bg-[#F6F8FA] hover:border-[#8C959F]'
                }`}
              >
                <Upload className="mb-2 h-6 w-6 text-[#57606A]" />
                <div className="text-sm font-medium text-[#1F2328]">
                  拖放 <span className="font-mono">.eml</span> 郵件原始檔至此，或點擊選取檔案
                </div>
                <p className="mt-1 text-xs text-[#57606A]">
                  Gmail 可透過信件右上角「⋮ → 下載郵件」取得 .eml 檔案
                </p>
              </div>
            )}
          </div>
        )}

        {/* Action & Pipeline Progress Footer */}
        <div className="mt-4 flex flex-col gap-3 border-t border-[#EAEEF2] pt-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            {STEPS.map((step) => {
              const isDone = progress.completedSteps.includes(step.id);
              const isActive = progress.activeStep === step.id;
              return (
                <div
                  key={step.id}
                  className={`inline-flex items-center gap-1.5 rounded border px-2 py-1 text-[11px] font-medium ${
                    isActive
                      ? 'border-[#0969DA] bg-[#DDF4FF] text-[#0969DA]'
                      : isDone
                        ? 'border-[#4AC26B] bg-[#DAFBE1] text-[#1A7F37]'
                        : 'border-[#D0D7DE] bg-[#F6F8FA] text-[#57606A]'
                  }`}
                >
                  {isActive && (
                    <span className="h-1.5 w-1.5 animate-ping rounded-full bg-[#0969DA]" />
                  )}
                  <span>{step.label}</span>
                </div>
              );
            })}
          </div>

          <button
            type="button"
            disabled={isAnalyzing}
            onClick={onRunAnalysis}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-md bg-[#1F2328] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#32383F] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" />
            <span>{isAnalyzing ? '鑑識分析執行中...' : '開始鑑識與查核網址'}</span>
          </button>
        </div>

        {isAnalyzing && progress.statusMessage && (
          <div className="mt-2 font-mono text-xs text-[#0969DA]">{progress.statusMessage}</div>
        )}
      </div>
    </section>
  );
}
