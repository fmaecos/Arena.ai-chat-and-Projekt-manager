import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { text, webUrl } from './domain.mjs';

export const REPO = 'fmaecos/Arena.ai-chat-and-Projekt-manager';
// Single source of truth for the version shown in the status bar and compared against releases.
export const appVersion = (() => {
  try { return text(JSON.parse(readFileSync(fileURLToPath(new URL('../package.json', import.meta.url)), 'utf8')).version, 40); }
  catch { return ''; }
})();

const parts = (value) => String(value).trim().replace(/^v/i, '').split('-')[0].split('.').map((part) => Number.parseInt(part, 10) || 0);
export function compareVersions(a, b) {
  const left = parts(a);
  const right = parts(b);
  for (let index = 0; index < 3; index++) {
    if ((left[index] || 0) !== (right[index] || 0)) return (left[index] || 0) < (right[index] || 0) ? -1 : 1;
  }
  return 0;
}

const wantedAsset = (platform) => platform === 'win32' ? /\.exe$/i : platform === 'darwin' ? /\.dmg$/i : /\.appimage$/i;
// Downloads are only offered from GitHub itself; a crafted release payload must not point anywhere else.
function safeDownload(value) {
  const url = webUrl(value);
  if (!url || !url.startsWith('https:')) return '';
  const host = new URL(url).hostname;
  return /(?:^|\.)github\.com$|(?:^|\.)githubusercontent\.com$/.test(host) ? url : '';
}

export async function updateStatus(fetcher, { current = appVersion, repo = REPO, platform = process.platform, timeout = 8000, endpoint } = {}) {
  const base = { state: 'unknown', current };
  if (!current) return base;
  try {
    const response = await fetcher(endpoint || `https://api.github.com/repos/${repo}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': `kontext/${current}`, 'X-GitHub-Api-Version': '2022-11-28' },
      signal: AbortSignal.timeout(timeout), redirect: 'error',
    });
    if (response.status === 404) return { ...base, state: 'none' };
    if (!response.ok) return base;
    const release = await response.json();
    const latest = text(String(release.tag_name || '').replace(/^v/i, ''), 40);
    if (!latest) return base;
    const publishedAt = text(release.published_at, 40);
    const url = safeDownload(release.html_url);
    if (compareVersions(current, latest) >= 0) return { state: 'current', current, latest, url, publishedAt };
    const wanted = wantedAsset(platform);
    const asset = (Array.isArray(release.assets) ? release.assets : []).find((entry) => wanted.test(String(entry?.name || '')));
    const download = asset ? safeDownload(asset.browser_download_url) : '';
    return { state: 'update', current, latest, url, publishedAt, notes: text(release.body, 4000),
      download, asset: download ? { name: text(asset.name, 200), size: Number(asset.size) || 0 } : null };
  } catch { return base; }
}
