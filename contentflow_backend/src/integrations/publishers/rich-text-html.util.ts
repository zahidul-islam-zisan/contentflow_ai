export interface RichTextMark {
  type?: string;
  attrs?: Record<string, unknown>;
}

export interface RichTextNode {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: RichTextMark[];
  content?: RichTextNode[];
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function sanitizeHref(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (/^(https?:\/\/|mailto:)/i.test(trimmed)) {
    return trimmed;
  }
  return null;
}

function renderMarks(escapedText: string, marks?: RichTextMark[]): string {
  if (!Array.isArray(marks) || marks.length === 0) return escapedText;
  let out = escapedText;
  for (const mark of marks) {
    if (mark.type === 'bold') out = `<strong>${out}</strong>`;
    else if (mark.type === 'italic') out = `<em>${out}</em>`;
    else if (mark.type === 'strike') out = `<s>${out}</s>`;
    else if (mark.type === 'code') out = `<code>${out}</code>`;
    else if (mark.type === 'link') {
      const href = sanitizeHref(mark.attrs?.href);
      if (href) {
        out = `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${out}</a>`;
      }
    }
  }
  return out;
}

function renderNode(node: RichTextNode): string {
  if (!node || typeof node !== 'object') return '';
  if (node.type === 'text') {
    return renderMarks(escapeHtml(node.text ?? ''), node.marks);
  }
  const inner = Array.isArray(node.content)
    ? node.content.map(renderNode).join('')
    : '';
  switch (node.type) {
    case 'doc':
      return inner;
    case 'paragraph':
      return `<p>${inner}</p>`;
    case 'heading': {
      const rawLevel = Number(node.attrs?.level ?? 2);
      const level = Math.min(6, Math.max(1, Number.isFinite(rawLevel) ? rawLevel : 2));
      return `<h${level}>${inner}</h${level}>`;
    }
    case 'bulletList':
      return `<ul>${inner}</ul>`;
    case 'orderedList':
      return `<ol>${inner}</ol>`;
    case 'listItem':
      return `<li>${inner}</li>`;
    case 'blockquote':
      return `<blockquote>${inner}</blockquote>`;
    case 'codeBlock':
      return `<pre><code>${inner}</code></pre>`;
    case 'hardBreak':
      return '<br />';
    case 'horizontalRule':
      return '<hr />';
    default:
      return inner;
  }
}

/** Converts TipTap/ProseMirror Rich Text JSON safely into escaped HTML. */
export function richTextToHtml(doc: unknown): string {
  if (typeof doc === 'string') {
    const trimmed = doc.trim();
    return trimmed ? `<p>${escapeHtml(trimmed)}</p>` : '';
  }
  if (!doc || typeof doc !== 'object') return '';
  return renderNode(doc as RichTextNode);
}

/** Extracts plain text from TipTap/ProseMirror Rich Text JSON for excerpts and captions. */
export function richTextToPlainText(doc: unknown): string {
  if (typeof doc === 'string') return doc.trim();
  if (!doc || typeof doc !== 'object') return '';

  const parts: string[] = [];
  const walk = (node: RichTextNode) => {
    if (!node || typeof node !== 'object') return;
    if (node.type === 'text' && node.text) {
      parts.push(node.text);
      return;
    }
    if (node.type === 'hardBreak') {
      parts.push('\n');
      return;
    }
    if (Array.isArray(node.content)) {
      for (const child of node.content) walk(child);
    }
    if (
      node.type === 'paragraph' ||
      node.type === 'heading' ||
      node.type === 'listItem' ||
      node.type === 'blockquote'
    ) {
      parts.push('\n');
    }
  };
  walk(doc as RichTextNode);
  return parts
    .join('')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const BLOCKED_HOSTS = new Set([
  '169.254.169.254',
  'metadata.google.internal',
  'metadata.goog',
]);

/** Rejects non-HTTP(S) schemes and cloud metadata IPs to reduce SSRF risk. */
export function assertSafeOutboundUrl(
  rawUrl: string,
  allowLocalhost = true,
): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`Invalid outbound URL: "${rawUrl}"`);
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Unsupported URL protocol "${parsed.protocol}". Use HTTP or HTTPS.`);
  }

  const host = parsed.hostname.toLowerCase();
  if (
    BLOCKED_HOSTS.has(host) ||
    host.startsWith('169.254.') ||
    host.startsWith('fd00:') ||
    host === '0.0.0.0'
  ) {
    throw new Error(`Blocked outbound host "${host}" for security reasons.`);
  }

  if (
    !allowLocalhost &&
    (host === 'localhost' || host === '127.0.0.1' || host === '::1')
  ) {
    throw new Error('Localhost targets are not allowed in production mode.');
  }

  return parsed;
}
