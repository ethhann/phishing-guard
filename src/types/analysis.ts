export type InputMode = 'text' | 'eml';

export type LlmProvider = 'openrouter' | 'openai' | 'gemini' | 'custom';

export interface ApiSettings {
  provider: LlmProvider;
  apiKey: string;
  model: string;
  customBaseUrl: string;
  openrouterAutoFallback: boolean;
  openrouterFreeOnly: boolean;
  storageMode: 'session' | 'local';
}

export interface HtmlLinkItem {
  href: string;
  anchorText: string;
  textMismatch: boolean;
}

export interface EmailAttachmentInfo {
  filename: string;
  mimeType: string;
  size: number;
}

export interface HeaderDiagnostics {
  fromRaw: string;
  fromDisplayName: string;
  fromAddress: string;
  fromDomain: string;
  replyToAddress: string;
  returnPathAddress: string;
  subject: string;
  date: string;
  authenticationResults: string;
  spfHeaderStatus: 'pass' | 'fail' | 'softfail' | 'neutral' | 'none' | 'unknown';
  dkimHeaderStatus: 'pass' | 'fail' | 'none' | 'unknown';
  dmarcHeaderStatus: 'pass' | 'fail' | 'none' | 'unknown';
  replyToMismatch: boolean;
  returnPathMismatch: boolean;
  displayNameSpoof: boolean;
}

export interface ParsedEmailData {
  mode: InputMode;
  headers: HeaderDiagnostics;
  textBody: string;
  htmlExtractedLinks: HtmlLinkItem[];
  regexUrls: string[];
  attachments: EmailAttachmentInfo[];
  hasFullHeaders: boolean;
}

export interface DnsAuthCheck {
  domain: string;
  spfFound: boolean;
  spfRecord: string | null;
  dmarcFound: boolean;
  dmarcRecord: string | null;
  status: 'ok' | 'partial' | 'missing' | 'skipped' | 'error';
  error?: string;
}

export interface RdapCheckResult {
  status: 'ok' | 'unavailable' | 'skipped' | 'error';
  createdAt: string | null;
  ageDays: number | null;
  registrar: string | null;
  note?: string;
}

export interface OpenPhishCheckResult {
  checked: boolean;
  matched: boolean;
  note?: string;
}

export interface LookalikeWarning {
  suspect: string;
  impersonating: string;
  reason: string;
}

export interface ExtractedContactOrUrl {
  value: string;
  category: 'url' | 'obfuscated_url' | 'line_id' | 'phone' | 'crypto_wallet' | 'email' | 'other';
  note: string;
}

export interface LlmAnalysisResult {
  extractedSender: string;
  extractedSubject: string;
  urlsAndContacts: ExtractedContactOrUrl[];
  lookalikeAnalysis: LookalikeWarning[];
  socialEngineeringTactics: string[];
  promptInjectionDetected: boolean;
  promptInjectionEvidence: string;
  llmRiskScore: number;
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH';
  summaryForUser: string;
  recommendedActions: string[];
}

export interface UrlCheckResult {
  id: string;
  rawUrl: string;
  normalizedUrl: string;
  defangedUrl: string;
  sources: Array<'html-href' | 'regex' | 'llm'>;
  anchorText?: string;
  anchorMismatch: boolean;
  hostname: string;
  subdomain: string;
  registeredDomain: string;
  publicSuffix: string;
  isIpHost: boolean;
  isPunycode: boolean;
  isShortener: boolean;
  rdap: RdapCheckResult;
  openPhish: OpenPhishCheckResult;
  llmLookalike: LookalikeWarning | null;
  heuristicFlags: string[];
  verdict: 'danger' | 'warning' | 'safe' | 'unknown';
}

export interface LlmCallMeta {
  provider: LlmProvider;
  modelRequested: string;
  modelActual: string;
  elapsedMs: number;
  attempts: number;
  promptTokens?: number;
  completionTokens?: number;
  providerName?: string;
  fallbackUsed: boolean;
}

export interface FullAnalysisReport {
  timestamp: string;
  mode: InputMode;
  confidenceLevel: 'high' | 'limited';
  parsedEmail: ParsedEmailData;
  dnsCheck: DnsAuthCheck;
  llmAnalysis: LlmAnalysisResult;
  urlChecks: UrlCheckResult[];
  nonUrlContacts: ExtractedContactOrUrl[];
  finalScore: number;
  finalLevel: 'LOW' | 'MEDIUM' | 'HIGH';
  redFlags: string[];
  llmMeta: LlmCallMeta;
  rawLlmJson: string;
}

export type PipelineStepId = 'parse' | 'llm' | 'verify' | 'score';

export interface PipelineProgress {
  activeStep: PipelineStepId | null;
  completedSteps: PipelineStepId[];
  statusMessage: string;
}

export interface DemoSample {
  id: string;
  badge: string;
  title: string;
  description: string;
  mode: InputMode;
  senderInput?: string;
  subjectInput?: string;
  bodyInput?: string;
  rawEml?: string;
  emlFilename?: string;
}
