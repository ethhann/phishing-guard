import {
  ApiSettings,
  FullAnalysisReport,
  InputMode,
  ParsedEmailData,
  PipelineProgress,
} from '../types/analysis';
import { parseEmlBuffer, parseRawTextEmail } from './emlParser';
import { analyzeWithLlm } from './llmClient';
import { buildUserPrompt, SYSTEM_PROMPT } from './prompts';
import { checkDomainDnsAuth, verifyAllUrls } from './urlChecker';

export async function runFullAnalysis(params: {
  mode: InputMode;
  emlBuffer?: ArrayBuffer;
  senderInput?: string;
  subjectInput?: string;
  bodyInput?: string;
  settings: ApiSettings;
  onProgress: (progress: PipelineProgress) => void;
}): Promise<FullAnalysisReport> {
  const { mode, emlBuffer, senderInput, subjectInput, bodyInput, settings, onProgress } = params;

  // Step 1: Parse Email / Text
  onProgress({
    activeStep: 'parse',
    completedSteps: [],
    statusMessage: mode === 'eml' ? '正在解析 .eml 標頭、MIME 與 HTML 隱藏連結...' : '正在擷取輸入文字與標準網址...',
  });

  let parsedEmail: ParsedEmailData;
  if (mode === 'eml') {
    if (!emlBuffer) throw new Error('請先選擇或拖放 .eml 檔案。');
    parsedEmail = await parseEmlBuffer(emlBuffer);
  } else {
    if (!(bodyInput || '').trim() && !(senderInput || '').trim()) {
      throw new Error('請貼上郵件內文或寄件者資訊後再開始分析。');
    }
    parsedEmail = parseRawTextEmail(senderInput || '', subjectInput || '', bodyInput || '');
  }

  // Step 2: LLM Semantic & Lookalike Reasoning
  onProgress({
    activeStep: 'llm',
    completedSteps: ['parse'],
    statusMessage: '正在準備連接 LLM 進行語意與字元偽裝分析...',
  });

  const userPrompt = buildUserPrompt(parsedEmail);
  const llmRes = await analyzeWithLlm({
    settings,
    systemPrompt: SYSTEM_PROMPT,
    userPrompt,
    onStatus: (msg) =>
      onProgress({
        activeStep: 'llm',
        completedSteps: ['parse'],
        statusMessage: msg,
      }),
  });

  // 決定要查 DNS 的寄件網域（EML 直接讀 header，文字模式從 LLM 擷取補充）
  let senderDomain = parsedEmail.headers.fromDomain;
  if (!senderDomain && llmRes.parsed.extractedSender) {
    const m = llmRes.parsed.extractedSender.match(/@([A-Z0-9.-]+\.[A-Z]{2,})/i);
    if (m) senderDomain = m[1].toLowerCase();
  }

  // Step 3: Parallel URL & DNS Verification
  onProgress({
    activeStep: 'verify',
    completedSteps: ['parse', 'llm'],
    statusMessage: '正在平行查核所有網址（RDAP 網域年齡、主網域拆解、OpenPhish、DNS）...',
  });

  const [dnsCheck, urlChecks] = await Promise.all([
    checkDomainDnsAuth(senderDomain),
    verifyAllUrls({
      htmlLinks: parsedEmail.htmlExtractedLinks,
      regexUrls: parsedEmail.regexUrls,
      llmContacts: llmRes.parsed.urlsAndContacts,
      lookalikes: llmRes.parsed.lookalikeAnalysis,
    }),
  ]);

  // Step 4: Deterministic Hybrid Risk Scoring
  onProgress({
    activeStep: 'score',
    completedSteps: ['parse', 'llm', 'verify'],
    statusMessage: '正在彙整硬體特徵與 AI 分析結果...',
  });

  const redFlags: string[] = [];
  let hardFloor = 0;

  if (llmRes.parsed.promptInjectionDetected) {
    hardFloor = Math.max(hardFloor, 85);
    redFlags.push('偵測到企圖操控 AI 判斷的 Prompt Injection 指令');
  }
  if (parsedEmail.headers.spfHeaderStatus === 'fail') {
    hardFloor = Math.max(hardFloor, 72);
    redFlags.push('郵件標頭 SPF 驗證失敗（寄件伺服器未經授權）');
  }
  if (parsedEmail.headers.dmarcHeaderStatus === 'fail') {
    hardFloor = Math.max(hardFloor, 72);
    redFlags.push('郵件標頭 DMARC 驗證失敗（寄件網域與實際發信不符）');
  }
  if (parsedEmail.headers.replyToMismatch) {
    hardFloor = Math.max(hardFloor, 68);
    redFlags.push(
      `Reply-To (${parsedEmail.headers.replyToAddress}) 與寄件人網域 (${parsedEmail.headers.fromDomain}) 不一致`
    );
  }
  if (parsedEmail.headers.displayNameSpoof) {
    hardFloor = Math.max(hardFloor, 65);
    redFlags.push('寄件人顯示名稱疑似冒充其他網域或 Email');
  }

  const anchorMismatchUrls = urlChecks.filter((u) => u.anchorMismatch);
  if (anchorMismatchUrls.length > 0) {
    hardFloor = Math.max(hardFloor, 85);
    redFlags.push(`發現 ${anchorMismatchUrls.length} 個 HTML 顯示文字與實際跳轉網址不符的隱藏連結`);
  }

  const openPhishHits = urlChecks.filter((u) => u.openPhish.matched);
  if (openPhishHits.length > 0) {
    hardFloor = Math.max(hardFloor, 95);
    redFlags.push(`命中 OpenPhish 已知惡意釣魚黑名單（${openPhishHits.length} 筆）`);
  }

  const freshDomains = urlChecks.filter(
    (u) => u.rdap.status === 'ok' && u.rdap.ageDays !== null && u.rdap.ageDays <= 30
  );
  if (freshDomains.length > 0) {
    hardFloor = Math.max(hardFloor, 78);
    redFlags.push(
      `連結包含極新註冊網域（最短僅註冊 ${Math.min(...freshDomains.map((d) => d.rdap.ageDays ?? 999))} 天）`
    );
  }

  if (llmRes.parsed.lookalikeAnalysis.length > 0) {
    hardFloor = Math.max(hardFloor, 75);
    for (const w of llmRes.parsed.lookalikeAnalysis) {
      redFlags.push(`疑似字元／結構偽裝：${w.suspect} 冒充 ${w.impersonating}`);
    }
  }

  if (dnsCheck.status === 'missing' && senderDomain) {
    redFlags.push(`寄件網域 ${senderDomain} 未查得 SPF 與 DMARC 防偽造 DNS 紀錄`);
  }

  const finalScore = Math.min(100, Math.max(llmRes.parsed.llmRiskScore, hardFloor));
  const finalLevel: FullAnalysisReport['finalLevel'] =
    finalScore >= 70 ? 'HIGH' : finalScore >= 35 ? 'MEDIUM' : 'LOW';

  const nonUrlContacts = llmRes.parsed.urlsAndContacts.filter(
    (c) => c.category !== 'url' && c.category !== 'obfuscated_url'
  );

  onProgress({
    activeStep: null,
    completedSteps: ['parse', 'llm', 'verify', 'score'],
    statusMessage: '分析完成',
  });

  return {
    timestamp: new Date().toISOString(),
    mode,
    confidenceLevel: parsedEmail.hasFullHeaders ? 'high' : 'limited',
    parsedEmail,
    dnsCheck,
    llmAnalysis: llmRes.parsed,
    urlChecks,
    nonUrlContacts,
    finalScore,
    finalLevel,
    redFlags: Array.from(new Set(redFlags)),
    llmMeta: llmRes.meta,
    rawLlmJson: llmRes.rawText,
  };
}
