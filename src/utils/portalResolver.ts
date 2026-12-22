import type { WorkspaceFile } from '../types/workspace';

export interface RecognizedLink {
  label: string;
  url: string;
}

const LINK_TAG_RE = /<link\b[^>]*>/gi;
const HREF_ATTR_RE = /\bhref\s*=\s*["']([^"']+)["']/i;
const REL_ATTR_RE = /\brel\s*=\s*["']([^"']+)["']/i;
const ANCHOR_RE = /<a\b[^>]*\bhref\s*=\s*["'](https?:\/\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
const PLAIN_URL_RE = /https?:\/\/[^\s"'<>)\]]+/gi;

function normalizeFileName(rawHref: string): string {
  const clean = rawHref.split('#')[0].split('?')[0].trim();
  const slash = clean.lastIndexOf('/');
  return (slash >= 0 ? clean.slice(slash + 1) : clean).toLowerCase();
}

export function isRelativeCssHref(href: string): boolean {
  const trimmed = href.trim();
  if (!trimmed) return false;
  if (/^(https?:|\/\/|data:|blob:)/i.test(trimmed)) return false;
  return /\.css($|[?#])/i.test(trimmed);
}

/**
 * Finds all relative stylesheet filenames referenced by an HTML document.
 */
export function extractLinkedStylesheets(html: string): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  const matches = html.match(LINK_TAG_RE) || [];
  for (const tag of matches) {
    const rel = REL_ATTR_RE.exec(tag)?.[1] || '';
    const href = HREF_ATTR_RE.exec(tag)?.[1] || '';
    if (rel.toLowerCase().includes('stylesheet') && isRelativeCssHref(href)) {
      const normalized = normalizeFileName(href);
      if (normalized && !seen.has(normalized)) {
        seen.add(normalized);
        found.push(href.trim());
      }
    }
  }
  return found;
}

/**
 * Detects companion CSS WorkspaceFiles referenced by an HTML file.
 * Checks the same folder first, then falls back to anywhere in the workspace.
 */
export function findCompanionCssFiles(
  htmlFile: WorkspaceFile,
  htmlContent: string,
  allFiles: WorkspaceFile[]
): WorkspaceFile[] {
  const hrefs = extractLinkedStylesheets(htmlContent);
  if (hrefs.length === 0) return [];

  const result: WorkspaceFile[] = [];
  const seenIds = new Set<number>();

  for (const href of hrefs) {
    const targetName = normalizeFileName(href);
    const sameFolder = allFiles.find(
      (f) =>
        f.id !== htmlFile.id &&
        f.subject === htmlFile.subject &&
        f.file_name.toLowerCase() === targetName
    );
    const anywhere =
      sameFolder ||
      allFiles.find(
        (f) => f.id !== htmlFile.id && f.file_name.toLowerCase() === targetName
      );
    if (anywhere && !seenIds.has(anywhere.id)) {
      seenIds.add(anywhere.id);
      result.push(anywhere);
    }
  }

  return result;
}

/**
 * Detects HTML portal files that link to a given CSS stylesheet.
 */
export function findLinkedPortalHtmlFiles(
  cssFile: WorkspaceFile,
  allFiles: WorkspaceFile[]
): WorkspaceFile[] {
  const targetLower = cssFile.file_name.toLowerCase();
  const matches: WorkspaceFile[] = [];
  const sameFolderFirst: WorkspaceFile[] = [];

  for (const f of allFiles) {
    if (f.id === cssFile.id) continue;
    const isHtml =
      f.file_type === 'web' || f.language === 'html' || /\.html?$/i.test(f.file_name);
    if (!isHtml) continue;
    const linked = extractLinkedStylesheets(f.content || '').map(normalizeFileName);
    if (linked.includes(targetLower)) {
      if (f.subject === cssFile.subject) {
        sameFolderFirst.push(f);
      } else {
        matches.push(f);
      }
    }
  }

  return [...sameFolderFirst, ...matches];
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function neutralizeStyleBreakout(cssText: string): string {
  return cssText.replace(/<\/style/gi, '<\\/style');
}

const PORTAL_PREVIEW_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src https: data: blob:; font-src https: data:; connect-src 'none'; form-action 'none'; base-uri 'none';";

function injectPreviewCsp(html: string): string {
  if (/http-equiv\s*=\s*["']content-security-policy["']/i.test(html)) {
    return html;
  }
  const metaTag = `<meta http-equiv="Content-Security-Policy" content="${PORTAL_PREVIEW_CSP}">`;
  if (/<head[^>]*>/i.test(html)) {
    return html.replace(/<head[^>]*>/i, (match) => `${match}\n${metaTag}`);
  }
  return `${metaTag}\n${html}`;
}

function sanitizeHttpUrl(rawUrl: string): string | null {
  try {
    const cleaned = rawUrl.replace(/[\u0000-\u001F\u007F]/g, '').trim();
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Injects linked workspace CSS files directly into the HTML document so
 * HTML+CSS gateway portals render their full styled output inside a sandboxed frame
 * even completely offline.
 */
export function buildPortalDocument(
  htmlContent: string,
  cssFiles: WorkspaceFile[],
  overrideCss?: { fileName: string; content: string }
): string {
  const cssByName = new Map<string, string>();
  for (const cf of cssFiles) {
    cssByName.set(cf.file_name.toLowerCase(), cf.content || '');
  }
  if (overrideCss) {
    cssByName.set(overrideCss.fileName.toLowerCase(), overrideCss.content);
  }

  const usedCss = new Set<string>();
  const replaced = htmlContent.replace(LINK_TAG_RE, (tag) => {
    const rel = REL_ATTR_RE.exec(tag)?.[1] || '';
    const href = HREF_ATTR_RE.exec(tag)?.[1] || '';
    if (!rel.toLowerCase().includes('stylesheet') || !isRelativeCssHref(href)) {
      return tag;
    }
    const key = normalizeFileName(href);
    const cssText = cssByName.get(key);
    if (typeof cssText === 'string') {
      usedCss.add(key);
      return `<style data-portal-css="${escapeHtmlAttr(href)}">\n${neutralizeStyleBreakout(cssText)}\n</style>`;
    }
    return tag;
  });

  // Append any extra linked CSS files that weren't directly replaced by tag match
  const extras: string[] = [];
  for (const [key, cssText] of cssByName.entries()) {
    if (!usedCss.has(key) && cssText.trim()) {
      extras.push(
        `<style data-portal-css="${escapeHtmlAttr(key)}">\n${neutralizeStyleBreakout(cssText)}\n</style>`
      );
    }
  }

  let output = replaced;
  if (extras.length > 0) {
    if (/<\/head>/i.test(output)) {
      output = output.replace(/<\/head>/i, `${extras.join('\n')}\n</head>`);
    } else {
      output = `${extras.join('\n')}\n${output}`;
    }
  }

  return injectPreviewCsp(output);
}

/**
 * Extracts clickable external http(s) links from HTML anchors or plain text files.
 */
export function extractExternalLinks(content: string, isHtml: boolean): RecognizedLink[] {
  if (!content) return [];
  const results: RecognizedLink[] = [];
  const seen = new Set<string>();

  if (isHtml) {
    ANCHOR_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = ANCHOR_RE.exec(content)) !== null) {
      const safeUrl = sanitizeHttpUrl(m[1]);
      if (!safeUrl) continue;
      const rawText = m[2].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
      if (!seen.has(safeUrl)) {
        seen.add(safeUrl);
        let fallbackLabel = safeUrl;
        try {
          fallbackLabel = new URL(safeUrl).hostname.replace(/^www\./, '');
        } catch {
          // keep url
        }
        results.push({ label: rawText || fallbackLabel, url: safeUrl });
      }
    }
    return results.slice(0, 12);
  }

  PLAIN_URL_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = PLAIN_URL_RE.exec(content)) !== null) {
    const safeUrl = sanitizeHttpUrl(match[0].replace(/[.,;:]+$/, ''));
    if (!safeUrl) continue;
    if (!seen.has(safeUrl)) {
      seen.add(safeUrl);
      let label = safeUrl;
      try {
        label = new URL(safeUrl).hostname.replace(/^www\./, '');
      } catch {
        // keep url
      }
      results.push({ label, url: safeUrl });
    }
  }
  return results.slice(0, 12);
}

/**
 * Returns true if the given file qualifies as a Gateway Portal (HTML file linking CSS or marked as portal).
 */
export function isGatewayPortalFile(file: WorkspaceFile, allFiles?: WorkspaceFile[]): boolean {
  if (file.isPortal) return true;
  const isHtml =
    file.file_type === 'web' || file.language === 'html' || /\.html?$/i.test(file.file_name);
  if (!isHtml) return false;
  if (extractLinkedStylesheets(file.content || '').length > 0) return true;
  if (allFiles && findCompanionCssFiles(file, file.content || '', allFiles).length > 0) {
    return true;
  }
  return false;
}
