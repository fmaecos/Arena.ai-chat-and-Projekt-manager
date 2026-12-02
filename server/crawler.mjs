import { createHash } from 'node:crypto';
import { AppError, archivePath, text } from './domain.mjs';
import { appVersion } from './update.mjs';

export const MAX_PAGES = 60;
const MAX_HTML = 2 * 1024 * 1024;
const TRACKING_PARAM = /^(?:utm_.+|ref|referrer|fbclid|gclid|mc_.+)$/i;
const BINARY_TARGET = /\.(?:png|jpe?g|gif|svg|webp|ico|avif|pdf|zip|gz|tar|woff2?|ttf|otf|eot|mp[34]|webm|ogg|wav)$/i;
const UA = `kontext/${appVersion || 'dev'}`;

// The crawler reaches the open web, so it stays on one public https origin: no IPs, no loopback,
// no local names. Anything else would let a page pull requests into the local desktop server.
const isLocalHost = (host) => host === 'localhost' || /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) || host.includes(':')
  || /\.(?:local|internal|lan|home)$/i.test(host);

export function crawlScope(value) {
  if (typeof value !== 'string' || value.length > 2048 || !value.startsWith('https:')) return null;
  let parsed;
  try { parsed = new URL(value); } catch { return null; }
  if (parsed.username || parsed.password || isLocalHost(parsed.hostname)) return null;
  return parsed.origin;
}

export function normalizeTarget(value, origin) {
  if (typeof value !== 'string' || !value.startsWith('https:')) return '';
  let parsed;
  try { parsed = new URL(value); } catch { return ''; }
  if (parsed.origin !== origin || parsed.username || parsed.password || isLocalHost(parsed.hostname)) return '';
  parsed.hash = '';
  for (const key of [...parsed.searchParams.keys()]) if (TRACKING_PARAM.test(key)) parsed.searchParams.delete(key);
  if (BINARY_TARGET.test(parsed.pathname)) return '';
  return parsed.href;
}

export function parseRobots(body) {
  const rules = { allow: [], disallow: [] };
  let applies = false;
  for (const raw of String(body || '').split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, '').trim();
    if (!line) continue;
    const separator = line.indexOf(':');
    if (separator < 0) continue;
    const field = line.slice(0, separator).trim().toLowerCase();
    const value = line.slice(separator + 1).trim();
    if (field === 'user-agent') { applies = value === '*'; continue; }
    if (!applies || !value) continue;
    if (field === 'disallow') rules.disallow.push(value);
    else if (field === 'allow') rules.allow.push(value);
  }
  return rules;
}

export function robotsAllows(pathname, rules = { allow: [], disallow: [] }) {
  const matches = (pattern) => pattern.endsWith('*') ? pathname.startsWith(pattern.slice(0, -1)) : pathname.startsWith(pattern);
  return !rules.disallow.some(matches) || rules.allow.some(matches);
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '—', ndash: '–', hellip: '…' };
export function decodeEntities(value) {
  return String(value).replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, entity) => {
    if (entity[0] === '#') {
      const code = /^[xX]/.test(entity[1]) ? Number.parseInt(entity.slice(2), 16) : Number.parseInt(entity.slice(1), 10);
      return Number.isSafeInteger(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : match;
    }
    return ENTITIES[entity.toLowerCase()] ?? match;
  });
}

const plain = (value) => value.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
const codeText = (value) => value.replace(/<[^>]*>/g, '').replace(/\r/g, '').trim();
const hrefOf = (attrs) => {
  const found = /\shref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(attrs);
  return found?.[1] ?? found?.[2] ?? found?.[3] ?? '';
};

// Deliberately a text extractor, not an HTML renderer: headings, lists, links and code blocks
// survive as Markdown, layout does not.
export function extractPage(html) {
  const cleaned = String(html || '')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|template|svg)\b[\s\S]*?<\/\1>/gi, ' ');
  const title = plain((cleaned.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [, ''])[1]).slice(0, 200);
  const links = [...cleaned.matchAll(/<a\b([^>]*)>/gi)].map((match) => decodeEntities(hrefOf(match[1]))).filter(Boolean);
  // The head is read above, not kept: leaving <title> in place would repeat the title inside the body.
  const body = cleaned
    .replace(/<head\b[\s\S]*?<\/head>/gi, ' ')
    .replace(/<title\b[\s\S]*?<\/title>/gi, ' ')
    .replace(/<pre\b[^>]*>([\s\S]*?)<\/pre>/gi, (_all, inner) => `\n\n\`\`\`\n${codeText(inner)}\n\`\`\`\n\n`)
    .replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (_all, level, inner) => `\n\n${'#'.repeat(Number(level))} ${plain(inner)}\n\n`)
    .replace(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi, (_all, attrs, inner) => {
      const target = hrefOf(attrs);
      const label = plain(inner);
      return target && label ? `[${label}](${target})` : label;
    })
    .replace(/<li\b[^>]*>/gi, '\n- ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?(?:p|div|section|article|ul|ol|table|thead|tbody|tr|header|footer|nav|aside|blockquote|figure|figcaption|main|dl|dt|dd|hr)\b[^>]*>/gi, '\n\n')
    .replace(/<[^>]*>/g, ' ');
  const markdown = decodeEntities(body).split('\n').map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return { title, links, markdown };
}

// URL paths are percent-encoded, so segments are decoded before they become a filename; anything
// that is not a letter, digit or one of .-+~@ collapses into underscores, which keeps '..' harmless.
const segment = (value) => {
  let decoded = value;
  try { decoded = decodeURIComponent(value); } catch { /* malformed escapes stay literal */ }
  return text(decodeEntities(decoded), 120).replace(/[^\p{L}\p{N}.\-+~@]+/gu, '_').replace(/^\.+/, '').slice(0, 80) || '_';
};

export function pagePath(url) {
  const parsed = new URL(url);
  const segments = parsed.pathname.split('/').filter(Boolean).map(segment);
  const suffix = parsed.search ? `_${createHash('sha1').update(parsed.search).digest('hex').slice(0, 8)}` : '';
  return `${segments.length ? segments.join('/') : 'index'}${suffix}.md`;
}

async function loadRobots(origin, fetcher, timeout) {
  try {
    const response = await fetcher(`${origin}/robots.txt`, { headers: { Accept: 'text/plain', 'User-Agent': UA },
      signal: AbortSignal.timeout(timeout), redirect: 'follow' });
    if (!response.ok) return { allow: [], disallow: [] };
    return parseRobots((await response.text()).slice(0, 64 * 1024));
  } catch { return { allow: [], disallow: [] }; }
}

export async function crawlSite({ startUrl, fetcher, maxPages = 20, timeout = 12000, delay = 200 } = {}) {
  const origin = crawlScope(startUrl);
  if (!origin) throw new AppError(400, 'Gib eine öffentliche HTTPS-Adresse ohne Zugangsdaten an.');
  if (typeof fetcher !== 'function') throw new AppError(400, 'Der Crawler braucht einen HTTP-Client.');
  const start = normalizeTarget(startUrl, origin);
  if (!start) throw new AppError(400, 'Diese Adresse liegt außerhalb des erlaubten Bereichs.');
  const limit = Math.min(Math.max(Math.trunc(Number(maxPages)) || 1, 1), MAX_PAGES);
  const robots = await loadRobots(origin, fetcher, timeout);
  const queue = [start];
  const seen = new Set([start]);
  const pages = [];
  const blocked = [];
  const failed = [];
  let truncated = false;
  while (queue.length) {
    if (pages.length >= limit) { truncated = true; break; }
    const url = queue.shift();
    if (!robotsAllows(new URL(url).pathname, robots)) { blocked.push(url); continue; }
    let response;
    try {
      response = await fetcher(url, { headers: { Accept: 'text/html,application/xhtml+xml', 'User-Agent': UA },
        signal: AbortSignal.timeout(timeout), redirect: 'follow' });
    } catch { failed.push({ url, reason: 'nicht erreichbar' }); continue; }
    const type = response.headers.get('content-type') || '';
    if (!response.ok || !/text\/html|application\/xhtml/i.test(type)) {
      failed.push({ url, reason: response.ok ? 'kein HTML' : `HTTP ${response.status}` });
      continue;
    }
    const { title, links, markdown } = extractPage((await response.text()).slice(0, MAX_HTML));
    pages.push({ url, path: pagePath(url), title: title || new URL(url).pathname, markdown });
    for (const link of links) {
      let absolute;
      try { absolute = new URL(link, url).href; } catch { continue; }
      const next = normalizeTarget(absolute, origin);
      if (next && !seen.has(next)) { seen.add(next); queue.push(next); }
    }
    if (delay > 0 && queue.length && pages.length < limit) await new Promise((resolve) => setTimeout(resolve, delay));
  }
  return { origin, limit, pages, blocked, failed, truncated };
}

export async function importCrawl(store, input, fetcher) {
  const projectId = store.projectId(input?.projectId);
  if (!projectId) throw new AppError(400, 'Wähle ein Projekt für die geladenen Seiten.');
  const prefix = text(input?.prefix, 320).replace(/^\/+|\/+$/g, '');
  if (prefix) archivePath(prefix);
  const result = await crawlSite({ startUrl: input?.startUrl, fetcher, maxPages: input?.maxPages });
  const saved = [];
  const skipped = [];
  for (const page of result.pages) {
    const path = `${prefix ? `${prefix}/` : ''}${page.path}`;
    const body = `# ${page.title}\n\nQuelle: ${page.url}\n\n${page.markdown}\n`;
    try {
      const file = store.addFile({ path: archivePath(path), projectId, mime: 'text/markdown' }, Buffer.from(body, 'utf8'));
      saved.push({ path: file.path, title: page.title, url: page.url });
    } catch { skipped.push({ path, reason: 'Pfad schon vorhanden' }); }
  }
  return { origin: result.origin, limit: result.limit, saved, skipped, blocked: result.blocked, failed: result.failed, truncated: result.truncated };
}
