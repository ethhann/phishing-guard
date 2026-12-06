import { parse as parseTld } from 'tldts';
import {
  DnsAuthCheck,
  ExtractedContactOrUrl,
  HtmlLinkItem,
  LookalikeWarning,
  OpenPhishCheckResult,
  RdapCheckResult,
  UrlCheckResult,
} from '../types/analysis';

const SHORTENER_DOMAINS = new Set([
  'bit.ly',
  'tinyurl.com',
  't.co',
  'goo.gl',
  'reurl.cc',
  'ppt.cc',
  'pse.is',
  'is.gd',
  'cutt.ly',
  'shorturl.at',
  'ow.ly',
  'rb.gy',
  'lihi.cc',
  'lihi1.com',
  'lihi2.com',
  'supr.link',
  'linktr.ee',
]);

const OPENPHISH_FEED_URL =
  'https://raw.githubusercontent.com/openphish/public_feed/refs/heads/main/feed.txt';

let cachedOpenPhish: { fetchedAt: number; urls: Set<string>; hosts: Set<string> } | null = null;
const OPENPHISH_TTL_MS = 15 * 60 * 1000;

export function normalizeUrlInput(raw: string): string {
  const trimmed = raw.trim();
  const deDefanged = trimmed
    .replace(/^hxxps?:\/\//i, (m) => (m.toLowerCase().startsWith('hxxps') ? 'https://' : 'http://'))
    .replace(/\[\.\]/g, '.')
    .replace(/\(\.\)/g, '.')
    .replace(/[),.;:!?'"<>\]}]+$/g, '');
  if (!/^https?:\/\//i.test(deDefanged)) {
    return `https://${deDefanged}`;
  }
  return deDefanged;
}

export function defangUrl(url: string): string {
  try {
    const parsed = new URL(normalizeUrlInput(url));
    const defangedProtocol = parsed.protocol === 'https:' ? 'hxxps://' : 'hxxp://';
    const defangedHost = parsed.host.replace(/\./g, '[.]');
    return `${defangedProtocol}${defangedHost}${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return url
      .replace(/^https:\/\//i, 'hxxps://')
      .replace(/^http:\/\//i, 'hxxp://')
      .replace(/\./g, '[.]');
  }
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
}

export async function checkDomainDnsAuth(domain: string): Promise<DnsAuthCheck> {
  const cleanDomain = domain.trim().toLowerCase();
  if (!cleanDomain || !cleanDomain.includes('.')) {
    return {
      domain: cleanDomain,
      spfFound: false,
      spfRecord: null,
      dmarcFound: false,
      dmarcRecord: null,
      status: 'skipped',
    };
  }

  try {
    const [spfResp, dmarcResp] = await Promise.all([
      fetchWithTimeout(
        `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(cleanDomain)}&type=TXT`,
        { headers: { Accept: 'application/dns-json' } },
        7000
      ),
      fetchWithTimeout(
        `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(`_dmarc.${cleanDomain}`)}&type=TXT`,
        { headers: { Accept: 'application/dns-json' } },
        7000
      ),
    ]);

    let spfRecord: string | null = null;
    let dmarcRecord: string | null = null;

    if (spfResp.ok) {
      const spfJson = (await spfResp.json()) as { Answer?: Array<{ data?: string }> };
      for (const ans of spfJson.Answer || []) {
        const txt = (ans.data || '').replace(/^"|"$/g, '');
        if (txt.toLowerCase().includes('v=spf1')) {
          spfRecord = txt;
          break;
        }
      }
    }

    if (dmarcResp.ok) {
      const dmarcJson = (await dmarcResp.json()) as { Answer?: Array<{ data?: string }> };
      for (const ans of dmarcJson.Answer || []) {
        const txt = (ans.data || '').replace(/^"|"$/g, '');
        if (txt.toLowerCase().includes('v=dmarc1')) {
          dmarcRecord = txt;
          break;
        }
      }
    }

    const spfFound = Boolean(spfRecord);
    const dmarcFound = Boolean(dmarcRecord);
    const status = spfFound && dmarcFound ? 'ok' : spfFound || dmarcFound ? 'partial' : 'missing';

    return {
      domain: cleanDomain,
      spfFound,
      spfRecord,
      dmarcFound,
      dmarcRecord,
      status,
    };
  } catch (err) {
    return {
      domain: cleanDomain,
      spfFound: false,
      spfRecord: null,
      dmarcFound: false,
      dmarcRecord: null,
      status: 'error',
      error: err instanceof Error ? err.message : 'DNS 查詢失敗',
    };
  }
}

export async function checkRdapDomain(registeredDomain: string): Promise<RdapCheckResult> {
  if (!registeredDomain) {
    return { status: 'skipped', createdAt: null, ageDays: null, registrar: null, note: '非有效網域' };
  }

  try {
    const resp = await fetchWithTimeout(
      `https://rdap.org/domain/${encodeURIComponent(registeredDomain)}`,
      { headers: { Accept: 'application/rdap+json, application/json' } },
      8000
    );

    if (resp.status === 404) {
      return {
        status: 'unavailable',
        createdAt: null,
        ageDays: null,
        registrar: null,
        note: 'RDAP 查無此網域註冊紀錄（可能未註冊或為偽造網域）',
      };
    }

    if (!resp.ok) {
      return {
        status: 'unavailable',
        createdAt: null,
        ageDays: null,
        registrar: null,
        note: `RDAP 回應 HTTP ${resp.status}`,
      };
    }

    const data = (await resp.json()) as {
      events?: Array<{ eventAction?: string; eventDate?: string }>;
      entities?: Array<{
        roles?: string[];
        vcardArray?: [string, Array<[string, Record<string, unknown>, string, string]>];
      }>;
    };

    let createdAt: string | null = null;
    let ageDays: number | null = null;

    for (const ev of data.events || []) {
      if (ev.eventAction === 'registration' && ev.eventDate) {
        createdAt = ev.eventDate;
        const parsedTime = Date.parse(ev.eventDate);
        if (!Number.isNaN(parsedTime)) {
          ageDays = Math.max(0, Math.floor((Date.now() - parsedTime) / (1000 * 60 * 60 * 24)));
        }
        break;
      }
    }

    let registrar: string | null = null;
    for (const ent of data.entities || []) {
      if (ent.roles?.includes('registrar') && Array.isArray(ent.vcardArray?.[1])) {
        const fnField = ent.vcardArray[1].find((item) => item[0] === 'fn');
        if (fnField && typeof fnField[3] === 'string') {
          registrar = fnField[3];
          break;
        }
      }
    }

    return {
      status: 'ok',
      createdAt,
      ageDays,
      registrar,
    };
  } catch {
    return {
      status: 'unavailable',
      createdAt: null,
      ageDays: null,
      registrar: null,
      note: '註冊局未開放瀏覽器 CORS 查詢或連線逾時',
    };
  }
}

async function loadOpenPhishCache(): Promise<{ urls: Set<string>; hosts: Set<string> } | null> {
  if (cachedOpenPhish && Date.now() - cachedOpenPhish.fetchedAt < OPENPHISH_TTL_MS) {
    return cachedOpenPhish;
  }
  try {
    const resp = await fetchWithTimeout(OPENPHISH_FEED_URL, {}, 8000);
    if (!resp.ok) return null;
    const text = await resp.text();
    const urls = new Set<string>();
    const hosts = new Set<string>();
    for (const line of text.split(/\r?\n/)) {
      const u = line.trim();
      if (!u) continue;
      urls.add(u);
      try {
        hosts.add(new URL(u).hostname.toLowerCase());
      } catch {
        // ignore invalid line
      }
    }
    cachedOpenPhish = { fetchedAt: Date.now(), urls, hosts };
    return cachedOpenPhish;
  } catch {
    return null;
  }
}

function findMatchingLookalike(
  hostname: string,
  registeredDomain: string,
  warnings: LookalikeWarning[]
): LookalikeWarning | null {
  const lowerHost = hostname.toLowerCase();
  const lowerReg = registeredDomain.toLowerCase();
  for (const w of warnings) {
    const suspect = w.suspect.toLowerCase();
    if (
      suspect === lowerHost ||
      suspect === lowerReg ||
      lowerHost.includes(suspect) ||
      suspect.includes(lowerReg)
    ) {
      return w;
    }
  }
  return null;
}

interface CandidateUrl {
  rawUrl: string;
  normalizedUrl: string;
  sources: Set<'html-href' | 'regex' | 'llm'>;
  anchorText?: string;
  anchorMismatch: boolean;
}

export async function verifyAllUrls(params: {
  htmlLinks: HtmlLinkItem[];
  regexUrls: string[];
  llmContacts: ExtractedContactOrUrl[];
  lookalikes: LookalikeWarning[];
}): Promise<UrlCheckResult[]> {
  const map = new Map<string, CandidateUrl>();

  const addCandidate = (
    raw: string,
    source: 'html-href' | 'regex' | 'llm',
    anchorText?: string,
    anchorMismatch = false
  ) => {
    const normalized = normalizeUrlInput(raw);
    let key = normalized;
    try {
      const u = new URL(normalized);
      key = `${u.protocol}//${u.host.toLowerCase()}${u.pathname}${u.search}`;
    } catch {
      // keep normalized
    }

    const existing = map.get(key);
    if (existing) {
      existing.sources.add(source);
      if (anchorMismatch) existing.anchorMismatch = true;
      if (anchorText && !existing.anchorText) existing.anchorText = anchorText;
    } else {
      map.set(key, {
        rawUrl: raw,
        normalizedUrl: normalized,
        sources: new Set([source]),
        anchorText,
        anchorMismatch,
      });
    }
  };

  for (const link of params.htmlLinks) {
    addCandidate(link.href, 'html-href', link.anchorText, link.textMismatch);
  }
  for (const u of params.regexUrls) {
    addCandidate(u, 'regex');
  }
  for (const item of params.llmContacts) {
    if (item.category === 'url' || item.category === 'obfuscated_url') {
      addCandidate(item.value, 'llm');
    }
  }

  const candidates = Array.from(map.values());
  if (candidates.length === 0) return [];

  const openPhish = await loadOpenPhishCache();

  // 對相同的 registeredDomain 快取 RDAP 查詢，避免重複打同一網域
  const rdapCache = new Map<string, Promise<RdapCheckResult>>();
  const getRdap = (regDomain: string): Promise<RdapCheckResult> => {
    if (!regDomain) {
      return Promise.resolve({ status: 'skipped', createdAt: null, ageDays: null, registrar: null });
    }
    const existing = rdapCache.get(regDomain);
    if (existing) return existing;
    const promise = checkRdapDomain(regDomain);
    rdapCache.set(regDomain, promise);
    return promise;
  };

  const results = await Promise.all(
    candidates.map(async (c, idx): Promise<UrlCheckResult> => {
      let hostname = '';
      try {
        hostname = new URL(c.normalizedUrl).hostname.toLowerCase();
      } catch {
        hostname = c.normalizedUrl;
      }

      const parsed = parseTld(c.normalizedUrl, { allowPrivateDomains: false });
      const registeredDomain = (parsed.domain || '').toLowerCase();
      const subdomain = (parsed.subdomain || '').toLowerCase();
      const publicSuffix = (parsed.publicSuffix || '').toLowerCase();
      const isIpHost = Boolean(parsed.isIp);
      const isPunycode = hostname.includes('xn--');
      const isShortener = SHORTENER_DOMAINS.has(registeredDomain) || SHORTENER_DOMAINS.has(hostname);

      const rdap = isIpHost
        ? { status: 'skipped' as const, createdAt: null, ageDays: null, registrar: null, note: 'IP 位址無網域年齡' }
        : await getRdap(registeredDomain);

      const openPhishResult: OpenPhishCheckResult = openPhish
        ? {
            checked: true,
            matched: openPhish.urls.has(c.normalizedUrl) || openPhish.hosts.has(hostname),
          }
        : {
            checked: false,
            matched: false,
            note: 'OpenPhish 清單暫時無法讀取',
          };

      const llmLookalike = findMatchingLookalike(hostname, registeredDomain, params.lookalikes);

      const heuristicFlags: string[] = [];
      if (c.anchorMismatch) {
        heuristicFlags.push('HTML 顯示文字與實際跳轉網域不符（隱藏連結偽裝）');
      }
      if (isIpHost) {
        heuristicFlags.push('直接使用 IP 位址作為主機，常見於免網域釣魚站');
      }
      if (isPunycode) {
        heuristicFlags.push('包含 Punycode (xn--) 國際化網域編碼，須防同形異義字欺騙');
      }
      if (isShortener) {
        heuristicFlags.push('使用短網址隱藏真實目的地（瀏覽器端受 CORS 限制無法自動展開）');
      }
      if (
        subdomain &&
        /\b(gov|bank|paypal|apple|microsoft|google|shopee|line|meta|facebook)\b/i.test(subdomain)
      ) {
        heuristicFlags.push(`子網域包含知名機構關鍵字 (${subdomain})，但真正主網域為 ${registeredDomain || hostname}`);
      }
      if (rdap.status === 'ok' && rdap.ageDays !== null && rdap.ageDays <= 30) {
        heuristicFlags.push(`高風險新網域：僅註冊 ${rdap.ageDays} 天`);
      } else if (rdap.status === 'unavailable' && rdap.note?.includes('查無')) {
        heuristicFlags.push('RDAP 查無此網域註冊紀錄');
      }

      let verdict: UrlCheckResult['verdict'] = 'safe';
      if (
        openPhishResult.matched ||
        c.anchorMismatch ||
        llmLookalike !== null ||
        (rdap.status === 'ok' && rdap.ageDays !== null && rdap.ageDays <= 14) ||
        isIpHost
      ) {
        verdict = 'danger';
      } else if (
        heuristicFlags.length > 0 ||
        (rdap.status === 'ok' && rdap.ageDays !== null && rdap.ageDays <= 60)
      ) {
        verdict = 'warning';
      } else if (rdap.status !== 'ok' && !openPhishResult.checked) {
        verdict = 'unknown';
      }

      return {
        id: `url_${idx + 1}`,
        rawUrl: c.rawUrl,
        normalizedUrl: c.normalizedUrl,
        defangedUrl: defangUrl(c.normalizedUrl),
        sources: Array.from(c.sources),
        anchorText: c.anchorText,
        anchorMismatch: c.anchorMismatch,
        hostname,
        subdomain,
        registeredDomain,
        publicSuffix,
        isIpHost,
        isPunycode,
        isShortener,
        rdap,
        openPhish: openPhishResult,
        llmLookalike,
        heuristicFlags,
        verdict,
      };
    })
  );

  return results;
}
