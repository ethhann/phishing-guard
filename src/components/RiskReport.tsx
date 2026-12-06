import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Globe,
  HelpCircle,
  Lock,
  Mail,
  Paperclip,
  ShieldAlert,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import { useState } from 'react';
import { FullAnalysisReport, UrlCheckResult } from '../types/analysis';

interface RiskReportProps {
  report: FullAnalysisReport;
}

function LevelBadge({ level }: { level: 'HIGH' | 'MEDIUM' | 'LOW' }) {
  if (level === 'HIGH') {
    return (
      <span className="inline-flex items-center gap-1 rounded border border-[#FF8182] bg-[#FFEBE9] px-2.5 py-1 text-xs font-semibold text-[#CF222E]">
        <ShieldAlert className="h-3.5 w-3.5" />
        高風險社交工程 / 釣魚
      </span>
    );
  }
  if (level === 'MEDIUM') {
    return (
      <span className="inline-flex items-center gap-1 rounded border border-[#D4A72C] bg-[#FFF8C5] px-2.5 py-1 text-xs font-semibold text-[#9A6700]">
        <AlertTriangle className="h-3.5 w-3.5" />
        中度可疑，需人工複查
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded border border-[#4AC26B] bg-[#DAFBE1] px-2.5 py-1 text-xs font-semibold text-[#1A7F37]">
      <ShieldCheck className="h-3.5 w-3.5" />
      低風險 / 未見明顯釣魚特徵
    </span>
  );
}

function StatusTag({
  status,
  label,
}: {
  status: 'pass' | 'fail' | 'warn' | 'neutral';
  label: string;
}) {
  const styles = {
    pass: 'border-[#4AC26B] bg-[#DAFBE1] text-[#1A7F37]',
    fail: 'border-[#FF8182] bg-[#FFEBE9] text-[#CF222E]',
    warn: 'border-[#D4A72C] bg-[#FFF8C5] text-[#9A6700]',
    neutral: 'border-[#D0D7DE] bg-[#F6F8FA] text-[#57606A]',
  }[status];

  return (
    <span className={`inline-block rounded border px-1.5 py-0.5 font-mono text-[11px] font-medium ${styles}`}>
      {label}
    </span>
  );
}

function CopyButton({ text, label = '複製' }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      className="inline-flex items-center gap-1 rounded border border-[#D0D7DE] bg-white px-2 py-0.5 text-[11px] font-medium text-[#57606A] hover:bg-[#F6F8FA] hover:text-[#1F2328]"
    >
      {copied ? <Check className="h-3 w-3 text-[#1A7F37]" /> : <Copy className="h-3 w-3" />}
      <span>{copied ? '已複製' : label}</span>
    </button>
  );
}

function VerdictBadge({ verdict }: { verdict: UrlCheckResult['verdict'] }) {
  switch (verdict) {
    case 'danger':
      return <StatusTag status="fail" label="高風險" />;
    case 'warning':
      return <StatusTag status="warn" label="可疑" />;
    case 'safe':
      return <StatusTag status="pass" label="未見異常" />;
    default:
      return <StatusTag status="neutral" label="待確認" />;
  }
}

export function RiskReport({ report }: RiskReportProps) {
  const [showRawJson, setShowRawJson] = useState(false);

  const scoreColor =
    report.finalScore >= 70
      ? 'bg-[#CF222E]'
      : report.finalScore >= 35
        ? 'bg-[#D4A72C]'
        : 'bg-[#1A7F37]';

  const { headers, attachments } = report.parsedEmail;

  return (
    <div className="space-y-4">
      {/* Prompt Injection Alert */}
      {report.llmAnalysis.promptInjectionDetected && (
        <div className="flex items-start gap-3 rounded-lg border border-[#FF8182] bg-[#FFEBE9] p-4 text-xs text-[#CF222E]">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="font-semibold">
              偵測到 Prompt Injection（AI 提示詞注入攻擊）企圖！
            </div>
            <p className="mt-1 text-[#1F2328]">
              信件內文夾帶企圖指示模型忽略規則或偽造低風險結果的語句，系統已攔截並強制列為高風險。
            </p>
            {report.llmAnalysis.promptInjectionEvidence && (
              <pre className="mt-2 max-w-full overflow-x-auto whitespace-pre-wrap break-words rounded border border-[#FF8182] bg-white p-2 font-mono text-[11px] text-[#CF222E]">
                {report.llmAnalysis.promptInjectionEvidence}
              </pre>
            )}
          </div>
        </div>
      )}

      {/* 1. Top Risk Summary Card */}
      <section className="rounded-lg border border-[#D0D7DE] bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#EAEEF2] pb-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <LevelBadge level={report.finalLevel} />
              {report.confidenceLevel === 'high' ? (
                <StatusTag status="pass" label="完整 .eml 鑑識模式" />
              ) : (
                <StatusTag status="warn" label="純文字模式：缺少伺服器標頭驗證" />
              )}
              <span className="font-mono text-[11px] text-[#57606A]">
                擷取網址 {report.urlChecks.length} 筆
              </span>
            </div>
            <p className="max-w-3xl text-sm leading-relaxed text-[#1F2328]">
              {report.llmAnalysis.summaryForUser}
            </p>
          </div>

          <div className="w-full rounded-md border border-[#D0D7DE] bg-[#F6F8FA] p-3 sm:w-56">
            <div className="flex items-baseline justify-between">
              <span className="text-xs font-medium text-[#57606A]">綜合風險評分</span>
              <span className="font-mono text-2xl font-bold text-[#1F2328]">
                {report.finalScore}
                <span className="text-xs font-normal text-[#57606A]"> / 100</span>
              </span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#EAEEF2]">
              <div
                className={`h-full transition-all ${scoreColor}`}
                style={{ width: `${report.finalScore}%` }}
              />
            </div>
            <div className="mt-2 flex items-center justify-between font-mono text-[10px] text-[#57606A]">
              <span>AI 評分: {report.llmAnalysis.llmRiskScore}</span>
              <span>{(report.llmMeta.elapsedMs / 1000).toFixed(1)}s</span>
            </div>
          </div>
        </div>

        {/* Confidence Limitation Warning for Text Mode */}
        {report.confidenceLevel === 'limited' && (
          <div className="mt-3 flex items-start gap-2 rounded-md border border-[#D4A72C] bg-[#FFF8C5] px-3 py-2 text-xs text-[#9A6700]">
            <HelpCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              目前為「純文字快速模式」，系統無法驗證寄件人真實伺服器標頭（SPF/DKIM）及 HTML 隱藏跳轉連結。若為重要通知，建議匯出{' '}
              <code className="font-mono font-semibold">.eml</code> 原始檔重新檢查。
            </span>
          </div>
        )}

        {/* Red Flags & Recommendations */}
        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#57606A]">
              關鍵紅旗警訊（Red Flags）
            </h3>
            {report.redFlags.length > 0 ? (
              <ul className="space-y-1.5 text-xs text-[#1F2328]">
                {report.redFlags.map((flag, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#CF222E]" />
                    <span>{flag}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="flex items-center gap-1.5 text-xs text-[#1A7F37]">
                <CheckCircle2 className="h-4 w-4" />
                <span>未發現明顯技術異常或高風險紅旗指標。</span>
              </div>
            )}
          </div>

          <div>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#57606A]">
              建議處置方式
            </h3>
            <ul className="space-y-1.5 text-xs text-[#1F2328]">
              {report.llmAnalysis.recommendedActions.map((act, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="font-mono text-[11px] font-semibold text-[#0969DA]">
                    {i + 1}.
                  </span>
                  <span>{act}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* 2. Two-column Diagnostics: Headers/DNS vs LLM Semantics */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Left: Sender Headers & DNS */}
        <section className="rounded-lg border border-[#D0D7DE] bg-white p-4">
          <div className="mb-3 flex items-center justify-between border-b border-[#EAEEF2] pb-2">
            <div className="flex items-center gap-2">
              <Mail className="h-4 w-4 text-[#57606A]" />
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#1F2328]">
                寄件人標頭與網域 DNS 驗證
              </h3>
            </div>
            {!report.parsedEmail.hasFullHeaders && (
              <span className="inline-flex items-center gap-1 text-[11px] text-[#57606A]">
                <Lock className="h-3 w-3" /> 僅部分資料
              </span>
            )}
          </div>

          <dl className="space-y-2.5 text-xs">
            <div className="grid grid-cols-3 gap-2">
              <dt className="text-[#57606A]">寄件人 (From)</dt>
              <dd className="col-span-2 break-all font-mono text-[11px] text-[#1F2328]">
                {headers.fromRaw || report.llmAnalysis.extractedSender || '(未提供)'}
              </dd>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <dt className="text-[#57606A]">主旨 (Subject)</dt>
              <dd className="col-span-2 break-words text-[#1F2328]">
                {headers.subject || report.llmAnalysis.extractedSubject || '(未提供)'}
              </dd>
            </div>

            {report.parsedEmail.hasFullHeaders && (
              <>
                <div className="grid grid-cols-3 gap-2">
                  <dt className="text-[#57606A]">回覆位址 (Reply-To)</dt>
                  <dd className="col-span-2 flex flex-wrap items-center gap-2 font-mono text-[11px]">
                    <span>{headers.replyToAddress || '(同寄件人)'}</span>
                    {headers.replyToMismatch && <StatusTag status="fail" label="網域不一致" />}
                  </dd>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <dt className="text-[#57606A]">退信路徑 (Return-Path)</dt>
                  <dd className="col-span-2 flex flex-wrap items-center gap-2 font-mono text-[11px]">
                    <span>{headers.returnPathAddress || '(無)'}</span>
                    {headers.returnPathMismatch && <StatusTag status="fail" label="網域不一致" />}
                  </dd>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <dt className="text-[#57606A]">Header 認證結果</dt>
                  <dd className="col-span-2 flex flex-wrap gap-1.5">
                    <StatusTag
                      status={
                        headers.spfHeaderStatus === 'pass'
                          ? 'pass'
                          : headers.spfHeaderStatus === 'fail'
                            ? 'fail'
                            : 'neutral'
                      }
                      label={`SPF:${headers.spfHeaderStatus}`}
                    />
                    <StatusTag
                      status={
                        headers.dkimHeaderStatus === 'pass'
                          ? 'pass'
                          : headers.dkimHeaderStatus === 'fail'
                            ? 'fail'
                            : 'neutral'
                      }
                      label={`DKIM:${headers.dkimHeaderStatus}`}
                    />
                    <StatusTag
                      status={
                        headers.dmarcHeaderStatus === 'pass'
                          ? 'pass'
                          : headers.dmarcHeaderStatus === 'fail'
                            ? 'fail'
                            : 'neutral'
                      }
                      label={`DMARC:${headers.dmarcHeaderStatus}`}
                    />
                  </dd>
                </div>
              </>
            )}

            <div className="grid grid-cols-3 gap-2 border-t border-[#EAEEF2] pt-2.5">
              <dt className="text-[#57606A]">網域即時 DNS 檢查</dt>
              <dd className="col-span-2 space-y-1.5">
                {report.dnsCheck.domain ? (
                  <>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-[11px] font-medium text-[#1F2328]">
                        {report.dnsCheck.domain}
                      </span>
                      <StatusTag
                        status={report.dnsCheck.spfFound ? 'pass' : 'warn'}
                        label={report.dnsCheck.spfFound ? 'SPF 已設定' : '查無 SPF'}
                      />
                      <StatusTag
                        status={report.dnsCheck.dmarcFound ? 'pass' : 'warn'}
                        label={report.dnsCheck.dmarcFound ? 'DMARC 已設定' : '查無 DMARC'}
                      />
                    </div>
                    {report.dnsCheck.spfRecord && (
                      <div className="truncate rounded bg-[#F6F8FA] px-2 py-1 font-mono text-[10px] text-[#57606A]">
                        {report.dnsCheck.spfRecord}
                      </div>
                    )}
                  </>
                ) : (
                  <span className="text-[#57606A]">未能取得寄件網域</span>
                )}
              </dd>
            </div>

            {attachments.length > 0 && (
              <div className="grid grid-cols-3 gap-2 border-t border-[#EAEEF2] pt-2.5">
                <dt className="flex items-center gap-1 text-[#57606A]">
                  <Paperclip className="h-3.5 w-3.5" /> 附件清單
                </dt>
                <dd className="col-span-2 space-y-1">
                  {attachments.map((att, idx) => (
                    <div key={idx} className="font-mono text-[11px] text-[#1F2328]">
                      {att.filename} ({att.mimeType}, {(att.size / 1024).toFixed(1)} KB)
                    </div>
                  ))}
                </dd>
              </div>
            )}
          </dl>
        </section>

        {/* Right: LLM Tactics, Lookalike & Non-URL Contacts */}
        <section className="rounded-lg border border-[#D0D7DE] bg-white p-4">
          <div className="mb-3 flex items-center justify-between border-b border-[#EAEEF2] pb-2">
            <div className="flex items-center gap-2">
              <Terminal className="h-4 w-4 text-[#57606A]" />
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#1F2328]">
                LLM 話術與字元混淆審查
              </h3>
            </div>
            <span className="font-mono text-[11px] text-[#57606A]">
              {report.llmMeta.modelActual}
            </span>
          </div>

          <div className="space-y-4 text-xs">
            <div>
              <div className="mb-1.5 text-[#57606A]">社交工程心理操縱標籤</div>
              {report.llmAnalysis.socialEngineeringTactics.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {report.llmAnalysis.socialEngineeringTactics.map((t, i) => (
                    <span
                      key={i}
                      className="rounded border border-[#D0D7DE] bg-[#F6F8FA] px-2 py-0.5 text-[11px] font-medium text-[#1F2328]"
                    >
                      {t}
                    </span>
                  ))}
                </div>
              ) : (
                <span className="text-[#57606A]">未偵測到明顯心理操縱話術</span>
              )}
            </div>

            <div>
              <div className="mb-1.5 text-[#57606A]">字元偽裝 / 視覺欺騙比對（Lookalike）</div>
              {report.llmAnalysis.lookalikeAnalysis.length > 0 ? (
                <div className="space-y-2">
                  {report.llmAnalysis.lookalikeAnalysis.map((item, i) => (
                    <div
                      key={i}
                      className="rounded-md border border-[#FF8182] bg-[#FFEBE9]/50 p-2.5"
                    >
                      <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                        <span className="font-semibold text-[#CF222E]">{item.suspect}</span>
                        <span className="text-[#57606A]">→ 疑似冒充</span>
                        <span className="font-semibold text-[#1F2328]">{item.impersonating}</span>
                      </div>
                      <p className="mt-1 text-[11px] text-[#1F2328]">{item.reason}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <span className="text-[#57606A]">未發現字元拼寫偽裝網域</span>
              )}
            </div>

            {report.nonUrlContacts.length > 0 && (
              <div>
                <div className="mb-1.5 text-[#57606A]">其他可疑聯絡管道 / 錢包（AI 擷取）</div>
                <div className="space-y-1.5">
                  {report.nonUrlContacts.map((c, i) => (
                    <div
                      key={i}
                      className="flex items-center justify-between gap-2 rounded border border-[#D0D7DE] bg-[#F6F8FA] px-2.5 py-1.5"
                    >
                      <div className="min-w-0">
                        <span className="mr-2 rounded bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-[#57606A]">
                          {c.category}
                        </span>
                        <span className="break-all font-mono text-[11px] font-medium text-[#1F2328]">
                          {c.value}
                        </span>
                        {c.note && (
                          <span className="ml-2 text-[11px] text-[#57606A]">({c.note})</span>
                        )}
                      </div>
                      <CopyButton text={c.value} />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* 3. Exhaustive URL Verification Table */}
      <section className="overflow-hidden rounded-lg border border-[#D0D7DE] bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D0D7DE] bg-[#F6F8FA] px-4 py-3">
          <div className="flex items-center gap-2">
            <Globe className="h-4 w-4 text-[#57606A]" />
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#1F2328]">
              信中所有網址逐一查核清單（共 {report.urlChecks.length} 筆 · 已全數無害化 Defang 顯示）
            </h3>
          </div>
          <span className="text-[11px] text-[#57606A]">
            整合程式 Regex / HTML &lt;a href&gt; 與 LLM 擷取結果，平行查詢 RDAP 與 OpenPhish
          </span>
        </div>

        {report.urlChecks.length === 0 ? (
          <div className="p-6 text-center text-xs text-[#57606A]">
            此信件未擷取出任何 HTTP/HTTPS 網址。
          </div>
        ) : (
          <>
          <div className="grid min-w-0 grid-cols-1 gap-3 p-3 xl:grid-cols-2">
            {report.urlChecks.map((u) => (
              <article key={u.id} className="min-w-0 rounded-md border border-[#D0D7DE] bg-white p-3">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <VerdictBadge verdict={u.verdict} />
                  {u.sources.map((src) => (
                    <span key={src} className="rounded bg-[#EAEEF2] px-1 py-0.5 font-mono text-[9px] text-[#57606A]">
                      {src}
                    </span>
                  ))}
                </div>

                <div className="mt-2 break-all font-mono text-[11px] font-medium text-[#1F2328]">
                  {u.defangedUrl}
                </div>
                {u.anchorMismatch && u.anchorText && (
                  <div className="mt-2 break-all rounded border border-[#FF8182] bg-[#FFEBE9] px-2 py-1 text-[11px] text-[#CF222E]">
                    畫面偽裝文字：<span className="font-mono">{u.anchorText}</span>
                  </div>
                )}
                <div className="mt-2">
                  <CopyButton text={u.defangedUrl} label="複製無害網址" />
                </div>

                <div className="mt-3 grid min-w-0 grid-cols-1 gap-3 border-t border-[#EAEEF2] pt-3 sm:grid-cols-2">
                  <div className="min-w-0 text-[11px]">
                    <div className="mb-1 text-[#57606A]">主網域結構拆解</div>
                    <div className="break-all font-mono">
                      {u.isIpHost ? (
                        <span className="font-semibold text-[#CF222E]">IP: {u.hostname}</span>
                      ) : (
                        <>
                          {u.subdomain && <span className="text-[#8C959F]">{u.subdomain}.</span>}
                          <span className="rounded bg-[#EAEEF2] px-1 py-0.5 font-semibold text-[#1F2328]">
                            {u.registeredDomain || u.hostname}
                          </span>
                        </>
                      )}
                    </div>
                    {u.isShortener && <div className="mt-1 text-[#9A6700]">短網址服務</div>}
                  </div>

                  <div className="min-w-0 text-[11px]">
                    <div className="mb-1 text-[#57606A]">RDAP 網域年齡</div>
                    {u.rdap.status === 'ok' && u.rdap.ageDays !== null ? (
                      <>
                        <div className={`font-mono font-semibold ${u.rdap.ageDays <= 30 ? 'text-[#CF222E]' : u.rdap.ageDays <= 90 ? 'text-[#9A6700]' : 'text-[#1A7F37]'}`}>
                          {u.rdap.ageDays} 天前註冊
                        </div>
                        <div className="font-mono text-[10px] text-[#57606A]">{u.rdap.createdAt?.slice(0, 10)}</div>
                        {u.rdap.registrar && <div className="break-words text-[10px] text-[#57606A]">{u.rdap.registrar}</div>}
                      </>
                    ) : (
                      <span className="break-words text-[#57606A]">{u.rdap.note || '無法取得'}</span>
                    )}
                  </div>

                  <div className="min-w-0 break-words text-[11px] sm:col-span-2">
                    <div className="mb-1 text-[#57606A]">情資與異常原因</div>
                    <div className="space-y-1">
                      <div>
                        OpenPhish：
                        {u.openPhish.checked ? (
                          u.openPhish.matched ? (
                            <span className="font-semibold text-[#CF222E]">命中釣魚黑名單</span>
                          ) : (
                            <span className="text-[#1A7F37]">未命中</span>
                          )
                        ) : (
                          <span className="text-[#57606A]">{u.openPhish.note}</span>
                        )}
                      </div>
                      {u.llmLookalike && <div className="text-[#CF222E]">字元偽裝：{u.llmLookalike.reason}</div>}
                      {u.heuristicFlags.map((flag, idx) => <div key={idx} className="text-[#9A6700]">• {flag}</div>)}
                      {!u.openPhish.matched && !u.llmLookalike && u.heuristicFlags.length === 0 && (
                        <span className="text-[#57606A]">無異常規則觸發</span>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </div>
          </>
        )}
      </section>

      {/* 4. Collapsible Raw JSON & Telemetry */}
      <section className="rounded-lg border border-[#D0D7DE] bg-white">
        <button
          type="button"
          onClick={() => setShowRawJson((v) => !v)}
          className="flex w-full flex-wrap items-start justify-between gap-2 px-4 py-3 text-left text-xs font-medium text-[#1F2328] hover:bg-[#F6F8FA]"
        >
          <div className="flex min-w-0 items-center gap-2">
            {showRawJson ? (
              <ChevronDown className="h-4 w-4 text-[#57606A]" />
            ) : (
              <ChevronRight className="h-4 w-4 text-[#57606A]" />
            )}
            <span>檢視完整分析 JSON 與模型執行遙測（供研究與 Benchmark 紀錄）</span>
          </div>
          <span className="max-w-full break-all font-mono text-left text-[11px] text-[#57606A] sm:text-right">
            model={report.llmMeta.modelActual} · attempts={report.llmMeta.attempts}
            {report.llmMeta.fallbackUsed ? ' (fallback)' : ''} · tokens=
            {report.llmMeta.promptTokens ?? '?'}/{report.llmMeta.completionTokens ?? '?'}
          </span>
        </button>

        {showRawJson && (
          <div className="border-t border-[#D0D7DE] bg-[#F6F8FA] p-4">
            <div className="mb-2 flex justify-end">
              <CopyButton text={JSON.stringify(report, null, 2)} label="複製完整報告 JSON" />
            </div>
            <pre className="max-h-96 overflow-auto rounded-md border border-[#D0D7DE] bg-white p-3 font-mono text-[11px] leading-relaxed text-[#1F2328]">
              {JSON.stringify(report, null, 2)}
            </pre>
          </div>
        )}
      </section>
    </div>
  );
}
