import PostalMime, { Email } from 'postal-mime';
import { getDomain } from 'tldts';
import {
  EmailAttachmentInfo,
  HeaderDiagnostics,
  HtmlLinkItem,
  ParsedEmailData,
} from '../types/analysis';

function extractEmailAddress(raw: string): { displayName: string; address: string; domain: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { displayName: '', address: '', domain: '' };
  }

  const angleMatch = trimmed.match(/^(.*?)<([^<>\s]+@[^<>\s]+)>/);
  if (angleMatch) {
    const displayName = angleMatch[1].replace(/^["']|["']$/g, '').trim();
    const address = angleMatch[2].trim().toLowerCase();
    const domain = address.split('@')[1] || '';
    return { displayName, address, domain };
  }

  const plainEmailMatch = trimmed.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  if (plainEmailMatch) {
    const address = plainEmailMatch[0].trim().toLowerCase();
    const domain = address.split('@')[1] || '';
    const displayName = trimmed.replace(plainEmailMatch[0], '').replace(/[<>"]/g, '').trim();
    return { displayName, address, domain };
  }

  return { displayName: trimmed, address: '', domain: '' };
}

function normalizeUrlCandidate(raw: string): string {
  return raw
    .trim()
    .replace(/^hxxps?:\/\//i, (m) => (m.toLowerCase().startsWith('hxxps') ? 'https://' : 'http://'))
    .replace(/\[\.\]/g, '.')
    .replace(/[),.;:!?'"<>\]}]+$/g, '');
}

export function extractRegexUrls(text: string): string[] {
  if (!text) return [];
  const pattern = /\b(?:https?|hxxps?):\/\/[^\s<>"'`)\]}]+/gi;
  const seen = new Set<string>();
  const results: string[] = [];
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    const cleaned = normalizeUrlCandidate(match[0]);
    if (cleaned && !seen.has(cleaned)) {
      seen.add(cleaned);
      results.push(cleaned);
    }
  }
  return results;
}

function stripHtmlToReadableText(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('script, style, noscript').forEach((el) => el.remove());
  return (doc.body?.textContent || '').replace(/\s+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

export function extractHtmlLinks(html: string): HtmlLinkItem[] {
  if (!html) return [];
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const anchors = Array.from(doc.querySelectorAll('a[href]'));
  const seen = new Set<string>();
  const items: HtmlLinkItem[] = [];

  for (const anchor of anchors) {
    const rawHref = (anchor.getAttribute('href') || '').trim();
    if (!/^https?:\/\//i.test(rawHref)) continue;

    const anchorText = (anchor.textContent || '').replace(/\s+/g, ' ').trim();
    let textMismatch = false;

    // 偵測顯示文字看起來像另一個網址（例如顯示銀行官網，實際 href 指向其他主網域）
    const textUrlMatch = anchorText.match(/https?:\/\/[^\s]+|(?:[a-z0-9-]+\.)+[a-z]{2,}/i);
    if (textUrlMatch) {
      const shownDomain = getDomain(textUrlMatch[0]);
      const actualDomain = getDomain(rawHref);
      if (shownDomain && actualDomain && shownDomain.toLowerCase() !== actualDomain.toLowerCase()) {
        textMismatch = true;
      }
    }

    const dedupeKey = `${rawHref}::${anchorText}`;
    if (!seen.has(dedupeKey)) {
      seen.add(dedupeKey);
      items.push({
        href: rawHref,
        anchorText,
        textMismatch,
      });
    }
  }

  return items;
}

function parseAuthStatus(
  authHeader: string,
  mechanism: 'spf' | 'dkim' | 'dmarc'
): 'pass' | 'fail' | 'softfail' | 'neutral' | 'none' | 'unknown' {
  if (!authHeader) return 'unknown';
  const regex = new RegExp(`${mechanism}\\s*=\\s*(pass|fail|softfail|neutral|none|permerror|temperror)`, 'i');
  const match = authHeader.match(regex);
  if (!match) return 'unknown';
  const val = match[1].toLowerCase();
  if (val === 'pass') return 'pass';
  if (val === 'fail' || val === 'permerror') return 'fail';
  if (val === 'softfail') return 'softfail';
  if (val === 'neutral') return 'neutral';
  if (val === 'none') return 'none';
  return 'unknown';
}

function detectDisplayNameSpoof(displayName: string, fromDomain: string): boolean {
  if (!displayName || !fromDomain) return false;
  // 情況 1：Display Name 內直接塞入另一個 Email 地址或網址網域
  const embeddedEmail = displayName.match(/[A-Z0-9._%+-]+@([A-Z0-9.-]+\.[A-Z]{2,})/i);
  if (embeddedEmail && embeddedEmail[1].toLowerCase() !== fromDomain.toLowerCase()) {
    return true;
  }
  const embeddedDomain = displayName.match(/\b([a-z0-9-]+\.(?:com|net|org|gov|edu)(?:\.[a-z]{2})?)\b/i);
  if (embeddedDomain) {
    const mentioned = getDomain(embeddedDomain[1]);
    const actual = getDomain(fromDomain);
    if (mentioned && actual && mentioned.toLowerCase() !== actual.toLowerCase()) {
      return true;
    }
  }
  return false;
}

export async function parseEmlBuffer(buffer: ArrayBuffer): Promise<ParsedEmailData> {
  const email: Email = await PostalMime.parse(buffer);

  const fromName = email.from?.name || '';
  const fromAddress = (email.from?.address || '').toLowerCase();
  const fromDomain = fromAddress.split('@')[1] || '';
  const fromRaw = fromName ? `${fromName} <${fromAddress}>` : fromAddress;

  const replyToObj = email.replyTo?.[0];
  const replyToAddress = (replyToObj?.address || '').toLowerCase();

  const headerMap = new Map<string, string[]>();
  for (const h of email.headers || []) {
    const key = h.key.toLowerCase();
    const list = headerMap.get(key) || [];
    list.push(h.value);
    headerMap.set(key, list);
  }

  const returnPathRaw = (headerMap.get('return-path') || [])[0] || '';
  const returnPathAddress = extractEmailAddress(returnPathRaw).address;
  const authResults = (headerMap.get('authentication-results') || []).join(' ; ');

  const spfStatus = parseAuthStatus(authResults, 'spf');
  const dkimRaw = parseAuthStatus(authResults, 'dkim');
  const dmarcRaw = parseAuthStatus(authResults, 'dmarc');

  const dkimStatus =
    dkimRaw === 'pass' || dkimRaw === 'fail' || dkimRaw === 'none' ? dkimRaw : 'unknown';
  const dmarcStatus =
    dmarcRaw === 'pass' || dmarcRaw === 'fail' || dmarcRaw === 'none' ? dmarcRaw : 'unknown';

  const fromRegDomain = getDomain(fromDomain) || fromDomain;
  const replyToDomain = replyToAddress.split('@')[1] || '';
  const replyToRegDomain = getDomain(replyToDomain) || replyToDomain;
  const returnPathDomain = returnPathAddress.split('@')[1] || '';
  const returnPathRegDomain = getDomain(returnPathDomain) || returnPathDomain;

  const replyToMismatch =
    Boolean(replyToRegDomain && fromRegDomain && replyToRegDomain !== fromRegDomain);
  const returnPathMismatch =
    Boolean(returnPathRegDomain && fromRegDomain && returnPathRegDomain !== fromRegDomain);

  const htmlLinks = email.html ? extractHtmlLinks(email.html) : [];
  const textBody =
    (email.text && email.text.trim()) ||
    (email.html ? stripHtmlToReadableText(email.html) : '') ||
    '';

  const regexUrls = extractRegexUrls(`${textBody}\n${htmlLinks.map((l) => l.href).join('\n')}`);

  const attachments: EmailAttachmentInfo[] = (email.attachments || []).map((att, idx) => ({
    filename: att.filename || `attachment_${idx + 1}`,
    mimeType: att.mimeType || 'application/octet-stream',
    size:
      typeof att.content === 'string'
        ? att.content.length
        : att.content instanceof ArrayBuffer
          ? att.content.byteLength
          : att.content.length,
  }));

  const headers: HeaderDiagnostics = {
    fromRaw,
    fromDisplayName: fromName,
    fromAddress,
    fromDomain,
    replyToAddress,
    returnPathAddress,
    subject: email.subject || '',
    date: email.date || '',
    authenticationResults: authResults,
    spfHeaderStatus: spfStatus,
    dkimHeaderStatus: dkimStatus,
    dmarcHeaderStatus: dmarcStatus,
    replyToMismatch,
    returnPathMismatch,
    displayNameSpoof: detectDisplayNameSpoof(fromName, fromDomain),
  };

  return {
    mode: 'eml',
    headers,
    textBody,
    htmlExtractedLinks: htmlLinks,
    regexUrls,
    attachments,
    hasFullHeaders: true,
  };
}

export function parseRawTextEmail(
  senderInput: string,
  subjectInput: string,
  bodyInput: string
): ParsedEmailData {
  const { displayName, address, domain } = extractEmailAddress(senderInput);
  const combinedText = [senderInput, subjectInput, bodyInput].filter(Boolean).join('\n');
  const regexUrls = extractRegexUrls(combinedText);

  const headers: HeaderDiagnostics = {
    fromRaw: senderInput.trim(),
    fromDisplayName: displayName,
    fromAddress: address,
    fromDomain: domain,
    replyToAddress: '',
    returnPathAddress: '',
    subject: subjectInput.trim(),
    date: '',
    authenticationResults: '',
    spfHeaderStatus: 'unknown',
    dkimHeaderStatus: 'unknown',
    dmarcHeaderStatus: 'unknown',
    replyToMismatch: false,
    returnPathMismatch: false,
    displayNameSpoof: detectDisplayNameSpoof(displayName, domain),
  };

  return {
    mode: 'text',
    headers,
    textBody: bodyInput.trim(),
    htmlExtractedLinks: [],
    regexUrls,
    attachments: [],
    hasFullHeaders: false,
  };
}
