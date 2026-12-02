import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { appVersion, compareVersions, REPO, updateStatus } from '../server/update.mjs';

const release = (overrides = {}) => ({
  tag_name: 'v0.3.0', html_url: `https://github.com/${REPO}/releases/tag/v0.3.0`, published_at: '2026-12-01T09:00:00Z',
  body: 'Neu: Aufgaben und Import.', assets: [
    { name: 'Kontext-0.3.0.AppImage', size: 900, browser_download_url: `https://github.com/${REPO}/releases/download/v0.3.0/Kontext-0.3.0.AppImage` },
    { name: 'Kontext Setup 0.3.0.exe', size: 800, browser_download_url: `https://github.com/${REPO}/releases/download/v0.3.0/Kontext%20Setup%200.3.0.exe` },
  ], ...overrides,
});
const fetcherFor = (payload, init = {}) => {
  const fetcher = async (url, options) => {
    fetcher.last = { url, options };
    return init.status ? new Response('', { status: init.status }) : Response.json(payload);
  };
  return fetcher;
};

test('the app version comes from package.json', () => {
  assert.equal(appVersion, JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version);
  assert.match(appVersion, /^\d+\.\d+\.\d+$/);
});

test('version comparison ignores the leading v and pre-release suffixes', () => {
  assert.equal(compareVersions('0.2.0', '0.3.0'), -1);
  assert.equal(compareVersions('v0.3.0', '0.2.9'), 1);
  assert.equal(compareVersions('0.3.0', 'v0.3.0'), 0);
  assert.equal(compareVersions('1.0.0', '0.99.99'), 1);
  assert.equal(compareVersions('0.10.0', '0.9.0'), 1);
});

test('a newer release is reported with the installer for this platform', async () => {
  const fetcher = fetcherFor(release());
  const status = await updateStatus(fetcher, { current: '0.2.0', platform: 'linux' });
  assert.equal(status.state, 'update');
  assert.deepEqual([status.current, status.latest], ['0.2.0', '0.3.0']);
  assert.match(status.download, /Kontext-0\.3\.0\.AppImage$/);
  assert.deepEqual(status.asset, { name: 'Kontext-0.3.0.AppImage', size: 900 });
  assert.equal(status.notes, 'Neu: Aufgaben und Import.');
  assert.equal(fetcher.last.url, `https://api.github.com/repos/${REPO}/releases/latest`);
  assert.equal(fetcher.last.options.headers['User-Agent'], 'kontext/0.2.0');
  const windows = await updateStatus(fetcherFor(release()), { current: '0.2.0', platform: 'win32' });
  assert.match(windows.download, /Kontext%20Setup%200\.3\.0\.exe$/);
});

test('the same or a newer local version needs no update', async () => {
  assert.equal((await updateStatus(fetcherFor(release()), { current: '0.3.0' })).state, 'current');
  assert.equal((await updateStatus(fetcherFor(release()), { current: '9.9.9' })).state, 'current');
});

test('missing releases, failing requests and forged download hosts are handled', async () => {
  assert.equal((await updateStatus(fetcherFor(null, { status: 404 }), { current: '0.2.0' })).state, 'none');
  assert.equal((await updateStatus(fetcherFor(null, { status: 500 }), { current: '0.2.0' })).state, 'unknown');
  assert.equal((await updateStatus(async () => { throw Error('offline'); }, { current: '0.2.0' })).state, 'unknown');
  assert.equal((await updateStatus(fetcherFor(release({ tag_name: '' })), { current: '0.2.0' })).state, 'unknown');
  const forged = release({ assets: [{ name: 'Kontext-0.3.0.AppImage', size: 1, browser_download_url: 'https://example.org/Kontext.AppImage' }] });
  const status = await updateStatus(fetcherFor(forged), { current: '0.2.0', platform: 'linux' });
  assert.equal(status.state, 'update');
  assert.deepEqual([status.download, status.asset], ['', null]);
  assert.equal(status.url, `https://github.com/${REPO}/releases/tag/v0.3.0`);
});

test('release responses are parsed from a real HTTP endpoint', async () => {
  const { createServer } = await import('node:http');
  const server = createServer((req, res) => {
    if (req.url === '/none') { res.writeHead(404, { 'Content-Type': 'application/json' }); return res.end('{"message":"Not Found"}'); }
    if (req.url === '/broken') { res.writeHead(503, { 'Content-Type': 'text/plain' }); return res.end('unavailable'); }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(release()));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const status = await updateStatus(fetch, { current: '0.2.0', platform: 'linux', endpoint: `${base}/latest` });
    assert.equal(status.state, 'update');
    assert.equal(status.latest, '0.3.0');
    assert.equal((await updateStatus(fetch, { current: '0.2.0', endpoint: `${base}/none` })).state, 'none');
    assert.equal((await updateStatus(fetch, { current: '0.2.0', endpoint: `${base}/broken` })).state, 'unknown');
  } finally { server.close(); }
});
