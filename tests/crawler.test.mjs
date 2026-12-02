import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crawlScope, crawlSite, decodeEntities, extractPage, importCrawl, normalizeTarget, pagePath, parseRobots, robotsAllows } from '../server/crawler.mjs';
import { Store } from '../server/store.mjs';

const ORIGIN = 'https://doku.example';
const html = (title, body) => `<html><head><title>${title}</title></head><body>${body}</body></html>`;
const site = {
  '/robots.txt': { type: 'text/plain', body: '# Kommentar\nUser-agent: *\nDisallow: /privat/\nAllow: /privat/offen\n' },
  '/': { type: 'text/html', body: html('Doku', '<h1>Start</h1><p>Hallo &amp; willkommen</p>'
    + '<ul><li><a href="/einfuehrung">Einführung</a></li><li><a href="/privat/geheim">Privat</a></li>'
    + '<li><a href="https://fremd.example/x">Fremd</a></li><li><a href="/kaputt">Kaputt</a></li><li><a href="/logo.png">Bild</a></li></ul>'
    + '<pre><code>const a = 1;\nif (a &lt; 2) {}</code></pre>') },
  '/einfuehrung': { type: 'text/html', body: html('Einführung', '<p>Mehr Text mit <a href="https://doku.example/einfuehrung?utm_source=mail#anker">Selbstverweis</a>.</p>') },
  '/privat/geheim': { type: 'text/html', body: html('Geheim', '<p>Sperrzone</p>') },
  '/kaputt': { status: 500, type: 'text/html', body: 'Fehler' },
  '/bild.pdf': { type: 'application/pdf', body: '%PDF' },
};
const fetcherFor = (extra = {}) => {
  const calls = [];
  const fetcher = async (url) => {
    calls.push(url);
    const path = new URL(url).pathname;
    const entry = extra[path] || site[path];
    if (!entry) return new Response('', { status: 404, headers: { 'content-type': 'text/html' } });
    return new Response(entry.body, { status: entry.status || 200, headers: { 'content-type': entry.type } });
  };
  fetcher.calls = calls;
  return fetcher;
};

test('only public https hosts without credentials are in scope', () => {
  assert.equal(crawlScope('https://doku.example/docs/'), ORIGIN);
  for (const value of ['http://doku.example/', 'https://user:pw@doku.example/', 'https://127.0.0.1:17654/',
    'https://localhost/', 'https://10.1.2.3/', 'https://nas.local/', 'https://[::1]/', 'ftp://doku.example/', 'kein-url', '']) {
    assert.equal(crawlScope(value), null, value);
  }
});

test('targets stay on the origin and lose hash and tracking parameters', () => {
  assert.equal(normalizeTarget('https://doku.example/a?utm_source=x&q=1#teil', ORIGIN), 'https://doku.example/a?q=1');
  assert.equal(normalizeTarget('https://doku.example/a', ORIGIN), 'https://doku.example/a');
  for (const value of ['https://fremd.example/a', 'http://doku.example/a', 'https://doku.example/bild.png',
    'https://doku.example/datei.pdf', 'https://127.0.0.1/a', 'https://doku.example/a?x=1']) {
    const expected = value === 'https://doku.example/a?x=1' ? value : '';
    assert.equal(normalizeTarget(value, ORIGIN), expected, value);
  }
});

test('robots.txt rules are parsed for the wildcard agent with allow winning', () => {
  const rules = parseRobots(site['/robots.txt'].body);
  assert.deepEqual(rules, { allow: ['/privat/offen'], disallow: ['/privat/'] });
  assert.equal(robotsAllows('/einfuehrung', rules), true);
  assert.equal(robotsAllows('/privat/geheim', rules), false);
  assert.equal(robotsAllows('/privat/offen', rules), true);
  assert.deepEqual(parseRobots('User-agent: Googlebot\nDisallow: /\n'), { allow: [], disallow: [] });
  assert.equal(robotsAllows('/alles', { allow: [], disallow: [] }), true);
});

test('entities decode including numeric references, unknown ones stay', () => {
  assert.equal(decodeEntities('a &amp; b &lt;c&gt;&#65;&#x42;&nbsp;&unbekannt;'), 'a & b <c>AB &unbekannt;');
});

test('pages become Markdown with headings, lists, links and code', () => {
  const { title, links, markdown } = extractPage(site['/'].body);
  assert.equal(title, 'Doku');
  assert.deepEqual(links, ['/einfuehrung', '/privat/geheim', 'https://fremd.example/x', '/kaputt', '/logo.png']);
  assert.match(markdown, /^# Start/);
  assert.doesNotMatch(markdown, /Doku/); // the <title> text must not leak into the body
  assert.match(markdown, /Hallo & willkommen/);
  assert.match(markdown, /- \[Einführung\]\(\/einfuehrung\)/);
  assert.match(markdown, /```\nconst a = 1;\nif \(a < 2\) \{\}\n```/);
  assert.equal(/<script|<style/.test(markdown), false);
  assert.equal(extractPage('<script>var x = "&amp;";</script><p>Hi</p>').markdown, 'Hi');
});

test('file paths are decoded, keep letters and cannot escape the folder', () => {
  assert.equal(pagePath('https://doku.example/'), 'index.md');
  assert.equal(pagePath('https://doku.example/docs/einfuehrung/'), 'docs/einfuehrung.md');
  assert.equal(pagePath('https://doku.example/a b/c?x=1'), 'a_b/c_7d98fb2a.md');
  assert.equal(pagePath('https://doku.example/%C3%BCber-uns'), 'über-uns.md');
  assert.equal(pagePath('https://doku.example/%2e%2e/secrets'), 'secrets.md');
  assert.notEqual(pagePath('https://doku.example/a?x=1'), pagePath('https://doku.example/a?x=2'));
});

test('a crawl stays in scope, obeys robots and reports failures', async () => {
  const fetcher = fetcherFor();
  const result = await crawlSite({ startUrl: `${ORIGIN}/`, fetcher, maxPages: 10, delay: 0 });
  assert.equal(result.origin, ORIGIN);
  assert.deepEqual(result.pages.map((page) => page.path).sort(), ['einfuehrung.md', 'index.md']);
  assert.deepEqual(result.blocked, [`${ORIGIN}/privat/geheim`]);
  assert.deepEqual(result.failed, [{ url: `${ORIGIN}/kaputt`, reason: 'HTTP 500' }]);
  assert.equal(result.truncated, false);
  assert.equal(fetcher.calls.includes(`${ORIGIN}/privat/geheim`), false);
  assert.equal(fetcher.calls.includes('https://fremd.example/x'), false);
  assert.equal(fetcher.calls.includes(`${ORIGIN}/logo.png`), false);
  // The tracking link points at an already seen page, so it is fetched exactly once.
  assert.equal(fetcher.calls.filter((url) => url.includes('/einfuehrung')).length, 1);
});

test('page limits truncate, unreachable hosts fail, and bad starts are rejected', async () => {
  const many = { '/': { type: 'text/html', body: html('Start', '<a href="/seite-0">Los</a>') } };
  for (let i = 0; i < 12; i++) many[`/seite-${i}`] = { type: 'text/html', body: html(`Seite ${i}`, `<a href="/seite-${i + 1}">weiter</a>`) };
  const limited = await crawlSite({ startUrl: ORIGIN, fetcher: fetcherFor(many), maxPages: 3, delay: 0 });
  assert.equal(limited.pages.length, 3);
  assert.equal(limited.truncated, true);
  assert.equal(limited.limit, 3);
  const offline = await crawlSite({ startUrl: ORIGIN, fetcher: async () => { throw Error('offline'); }, delay: 0 });
  assert.deepEqual([offline.pages.length, offline.failed.length], [0, 1]);
  await assert.rejects(crawlSite({ startUrl: 'http://doku.example/', fetcher: globalThis.fetch }), /HTTPS/);
  await assert.rejects(crawlSite({ startUrl: 'https://127.0.0.1/', fetcher: fetcherFor() }), /HTTPS/);
  await assert.rejects(crawlSite({ startUrl: `${ORIGIN}/`, fetcher: 'kein-fetcher' }), /HTTP-Client/);
});

test('crawled pages land in the project as Markdown files without duplicates', async () => {
  const store = new Store();
  try {
    const project = store.saveProject({ name: 'Doku' });
    await assert.rejects(importCrawl(store, { startUrl: `${ORIGIN}/` }, fetcherFor()), /Projekt/);
    const result = await importCrawl(store, { startUrl: `${ORIGIN}/`, projectId: project.id, prefix: 'doku/', maxPages: 5 }, fetcherFor());
    assert.deepEqual(result.saved.map((page) => page.path).sort(), ['doku/einfuehrung.md', 'doku/index.md']);
    assert.equal(result.skipped.length, 0);
    const files = store.files(project.id);
    assert.equal(files.length, 2);
    assert.equal(files.every((file) => file.mime === 'text/markdown'), true);
    const body = Buffer.from(store.file(files.find((file) => file.path === 'doku/index.md').id).data, 'base64').toString();
    assert.match(body, /^# Doku\n\nQuelle: https:\/\/doku\.example\/\n\n# Start/);
    assert.match(body, /Hallo & willkommen/);
    const again = await importCrawl(store, { startUrl: `${ORIGIN}/`, projectId: project.id, prefix: 'doku/' }, fetcherFor());
    assert.deepEqual([again.saved.length, again.skipped.length], [0, 2]);
    assert.equal(store.files(project.id).length, 2);
  } finally { store.close(); }
});
