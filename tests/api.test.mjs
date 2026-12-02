import { beforeEach, afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, get } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApi } from '../server/api.mjs';
import { Store } from '../server/store.mjs';

const desktopToken = 'private-desktop-token-test';
const ext = 'a'.repeat(32);
const origin = `chrome-extension://${ext}`;
const sample = {
  tab: { id: 14, windowId: 2, url: 'https://chatgpt.com/c/example', title: 'Testchat' },
  chat: { title: 'Testchat', messages: [
    { id: 'u', role: 'user', blocks: [{ type: 'text', text: 'Wie speichere ich Daten?' }] },
    { id: 'a', role: 'assistant', blocks: [{ type: 'text', text: 'SQLite hilft bei der Archivierung.' },
      { type: 'code', language: 'sql', text: 'SELECT * FROM chats;' }, { type: 'attachment', text: 'plan.md', url: 'javascript:alert(1)' }] },
  ] },
};
let server, service, base, port, mockFetch;
beforeEach(async () => {
  server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  port = server.address().port;
  base = `http://127.0.0.1:${port}`;
  mockFetch = () => { throw Error('no configured providers'); };
  service = createApi({ desktopToken, port, fetcher: (...args) => mockFetch(...args) });
  server.on('request', service.handler);
});
afterEach(async () => {
  service.channel.reset();
  await new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); });
  service.store.close();
});
async function call(path, method = 'GET', data, headers = {}) {
  const response = await fetch(`${base}/api${path}`, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${desktopToken}`, ...headers },
    body: data === undefined ? undefined : JSON.stringify(data) });
  return { status: response.status, data: await response.json() };
}
const settings = async () => (await call('/settings')).data;
async function pair(code = null) {
  code ??= (await settings()).pairingCode;
  const headers = { Authorization: `Bearer ${code}`, Origin: origin, 'X-Kontext-Extension-Id': ext };
  assert.equal((await call('/extension/hello', 'POST', {}, headers)).status, 200);
  return headers;
}

test('desktop-only API, pairing, origin binding and rotation', async () => {
  assert.equal((await call('/bootstrap', 'GET', undefined, { Authorization: '' })).status, 401);
  assert.equal((await call('/bootstrap', 'GET', undefined, { Origin: 'https://example.com' })).status, 401);
  const badHost = await new Promise((resolve, reject) => get(`${base}/api/bootstrap`, {
    headers: { Host: `example.com:${port}`, Authorization: `Bearer ${desktopToken}` },
  }, (response) => { response.resume(); resolve(response.statusCode); }).on('error', reject));
  assert.equal(badHost, 404);
  const code = (await settings()).pairingCode;
  assert.match(code, /^[\w-]{32}$/);
  assert.equal((await call('/extension/snapshot', 'POST', sample, { Origin: origin, 'X-Kontext-Extension-Id': ext, Authorization: `Bearer ${code}` })).status, 401);
  const headers = await pair(code);
  assert.equal((await call('/extension/hello', 'POST', {}, { ...headers, Origin: 'https://chatgpt.com' })).status, 403);
  assert.equal((await call('/extension/hello', 'POST', {}, { ...headers, Origin: `chrome-extension://${'b'.repeat(32)}`, 'X-Kontext-Extension-Id': 'b'.repeat(32) })).status, 403);
  assert.equal((await call('/bootstrap', 'GET', undefined, { Authorization: headers.Authorization })).status, 401);
  const rotated = await call('/pairing/rotate', 'POST', {});
  assert.notEqual(rotated.data.pairingCode, code);
  assert.equal((await call('/extension/hello', 'POST', {}, headers)).status, 401);
  assert.equal((await call('/live')).data.connection, 'unpaired');
});

test('capture -> archive -> whole-text search, snippets, edit and deduplicate', async () => {
  const headers = await pair();
  assert.equal((await call('/extension/snapshot', 'POST', sample, headers)).status, 200);
  const live = (await call('/live')).data.live;
  assert.equal(live.messages[1].blocks[2].url, '');
  const unchanged = (await call(`/live/${live.revision}`)).data;
  assert.equal(unchanged.unchanged, true);
  assert.equal(unchanged.live, undefined);
  assert.equal((await call('/chats', 'POST', { revision: 'wrong' })).status, 409);
  const project = (await call('/projects', 'POST', { name: 'Prototyp', color: 'blue' })).data;
  const first = await call('/chats', 'POST', { title: 'Mein Archivchat', projectId: project.id, revision: live.revision });
  assert.equal(first.status, 201);
  assert.equal(first.data.count, 2);
  const search = await call('/search', 'POST', { query: 'SELECT chats' });
  assert.equal(search.status, 200);
  assert.equal(search.data.chats[0].id, first.data.id);
  assert.equal((await call('/search', 'POST', { query: '%' })).data.chats.length, 0);
  assert.deepEqual((await call('/snippets')).data[0], { chatId: first.data.id, title: 'Mein Archivchat', projectId: project.id, language: 'sql', messageIndex: 1, blockIndex: 1 });
  const second = await call('/chats', 'POST', { revision: live.revision });
  assert.equal(second.data.id, first.data.id);
  assert.equal(second.data.projectId, project.id);
  const rename = await call(`/chats/${first.data.id}`, 'PATCH', { title: 'Umbenannt' });
  assert.equal(rename.data.title, 'Umbenannt');
  await call('/extension/snapshot', 'POST', { tab: null }, headers);
  assert.equal((await call('/live')).data.live, null);
  assert.equal((await call(`/chats/${first.data.id}`)).data.messages.length, 2);
});

test('file bytes, project export, move and delete; project deletion keeps files', async () => {
  const project = (await call('/projects', 'POST', { name: 'Dokumente' })).data;
  const data = Buffer.from('Grüße\n').toString('base64');
  const item = await call('/files', 'POST', { path: 'src/grüße.md', mime: 'text/markdown', data, projectId: project.id });
  assert.equal(item.status, 201);
  assert.equal(item.data.size, Buffer.from(data, 'base64').length);
  assert.equal((await call('/files', 'POST', { path: '../a.txt', data })).status, 400);
  assert.equal((await call('/files', 'POST', { path: 'src/Grüße.md', data, projectId: project.id })).status, 409);
  assert.equal((await call(`/files/${item.data.id}`)).data.data, data);
  const file = (await call(`/files/${item.data.id}`, 'PATCH', { path: 'docs/planung.md' })).data;
  assert.equal(file.name, 'planung.md');
  const backup = (await call(`/projects/${project.id}/export`)).data;
  assert.equal(backup.format, 'kontext-project-v1');
  assert.equal(backup.files[0].data, data);
  await call(`/projects/${project.id}`, 'DELETE');
  assert.equal((await call(`/files/${file.id}`)).data.projectId, null);
  await call(`/files/${file.id}`, 'DELETE');
  assert.equal((await call(`/files/${file.id}`)).status, 404);
});

test('browser commands are allowlisted and delivered only after approval', async () => {
  const headers = await pair();
  await call('/extension/snapshot', 'POST', sample, headers);
  const proposed = (await call('/assistant', 'POST', { prompt: 'Öffne example.org.' })).data;
  assert.deepEqual(proposed.action, { type: 'open_tab', url: 'https://example.org/' });
  assert.equal(service.channel.commands.size, 0);
  assert.equal((await call('/browser/commands', 'POST', { type: 'execute', command: 'echo' })).status, 400);
  assert.equal((await call('/browser/commands', 'POST', { type: 'open_tab', url: 'file:///tmp/untrusted' })).status, 400);
  assert.equal((await call('/browser/commands', 'POST', { type: 'draft_text', text: 'Entwurf', revision: (await call('/live')).data.live.revision })).status, 400);
  const poll = call('/extension/poll', 'POST', {}, headers);
  const approved = (await call('/browser/commands', 'POST', proposed.action)).data;
  assert.deepEqual((await poll).data.commands, [{ id: approved.id, action: proposed.action, target: null }]);
  await call('/extension/ack', 'POST', { id: approved.id, ok: true, note: 'Geöffnet.' }, headers);
  assert.equal((await call(`/browser/commands/${approved.id}`)).data.status, 'done');
});

test('Ollama sees the live chat only on request; transcription uses localhost', async () => {
  const headers = await pair();
  await call('/extension/snapshot', 'POST', sample, headers);
  assert.equal((await call('/settings', 'PATCH', { ollamaUrl: 'https://example.org' })).status, 400);
  let request;
  mockFetch = async (url, options) => {
    request = { url, options };
    if (url.endsWith('/api/chat')) return Response.json({ message: { content: '{"reply":"Hallo","action":{"type":"execute","command":"echo"}}' } });
    return Response.json({ text: 'Das ist ein Test.' });
  };
  const normal = (await call('/assistant', 'POST', { prompt: 'Hallo' })).data;
  assert.equal(normal.reply, 'Hallo');
  assert.equal(normal.action, null);
  assert.equal(request.options.body.includes('SQLite hilft'), false);
  await call('/assistant', 'POST', { prompt: 'Fasse den Chat zusammen.' });
  assert.equal(request.options.body.includes('SQLite hilft'), true);
  const converted = await call('/transcribe', 'POST', { data: Buffer.from('fixture').toString('base64'), mime: 'audio/webm;codecs=opus' });
  assert.equal(converted.data.text, 'Das ist ein Test.');
  assert.equal(request.url, 'http://127.0.0.1:17861/v1/audio/transcriptions');
  assert.equal(request.options.headers['X-Kontext-Audio'], '1');
});

test('SQLite persistence across application restarts', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'kontext-test-'));
  try {
    const path = join(dir, 'workspace.sqlite');
    const first = new Store(path);
    const code = first.setting('pairingCode');
    const project = first.saveProject({ name: 'Beständig' });
    const file = first.addFile({ path: 'test.txt', projectId: project.id }, Buffer.from('local only'));
    first.close();
    const second = new Store(path);
    assert.equal(second.setting('pairingCode'), code);
    assert.equal(second.project(project.id).fileCount, 1);
    assert.equal(Buffer.from(second.file(file.id).data, 'base64').toString(), 'local only');
    second.close();
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('workspace instructions propose allowlisted views and seed a project dialog', async () => {
  const view = (await call('/assistant', 'POST', { prompt: 'Zeige meine Projekte.' })).data.action;
  assert.deepEqual(view, { type: 'navigate_workspace', page: 'projects' });
  const draft = (await call('/assistant', 'POST', { prompt: 'Erstelle ein Projekt namens Relaunch.' })).data.action;
  assert.deepEqual(draft, { type: 'new_project', name: 'Relaunch' });
  assert.equal((await call('/bootstrap')).data.projects.length, 0);
  assert.equal((await call('/browser/commands', 'POST', view)).status, 400);
});

test('tasks are workspace records with project link, status, search and export', async () => {
  assert.deepEqual((await call('/bootstrap')).data.tasks, []);
  const project = (await call('/projects', 'POST', { name: 'Archivpflege' })).data;
  const created = await call('/tasks', 'POST', { title: 'Drei Chats prüfen', notes: '- Chat A\n- Chat B', projectId: project.id });
  assert.equal(created.status, 201);
  assert.deepEqual([created.data.status, created.data.source, created.data.sourceRun, created.data.completedAt], ['open', 'manual', '', null]);
  assert.equal((await call('/tasks', 'POST', { title: '   ' })).status, 400);
  assert.equal((await call('/tasks', 'POST', { title: 'Fremd', projectId: 'gibt-es-nicht' })).status, 400);
  const done = (await call(`/tasks/${created.data.id}`, 'PATCH', { status: 'done' })).data;
  assert.equal(done.status, 'done');
  assert.ok(done.completedAt);
  assert.equal((await call(`/tasks/${created.data.id}`, 'PATCH', { status: 'open' })).data.completedAt, null);
  assert.equal((await call(`/tasks/${created.data.id}`, 'PATCH', { title: 'Vier Chats prüfen' })).data.notes, '- Chat A\n- Chat B');
  assert.equal((await call('/search', 'POST', { query: 'Chats prüfen' })).data.tasks[0].id, created.data.id);
  assert.deepEqual((await call('/assistant', 'POST', { prompt: 'Zeige meine Aufgaben.' })).data.action, { type: 'navigate_workspace', page: 'tasks' });
  assert.equal((await call(`/projects/${project.id}/export`)).data.tasks[0].id, created.data.id);
  await call(`/projects/${project.id}`, 'DELETE');
  assert.equal((await call(`/tasks/${created.data.id}`)).data.projectId, null);
  assert.equal((await call(`/tasks/${created.data.id}`, 'DELETE')).data.deleted, true);
  assert.equal((await call(`/tasks/${created.data.id}`)).status, 404);
  assert.equal((await call(`/tasks/${created.data.id}`, 'DELETE')).status, 404);
});

test('tasks link to a chat, projects count open tasks and cleanup removes only completed ones', async () => {
  const project = (await call('/projects', 'POST', { name: 'Review' })).data;
  const headers = await pair();
  await call('/extension/snapshot', 'POST', sample, headers);
  const chat = (await call('/chats', 'POST', { projectId: project.id, revision: (await call('/live')).data.live.revision })).data;
  assert.equal((await call('/tasks', 'POST', { title: 'Mit Chat', chatId: chat.id, projectId: project.id })).status, 201);
  assert.equal((await call('/tasks', 'POST', { title: 'Falscher Chat', chatId: 'unbekannt' })).status, 400);
  const linked = (await call('/bootstrap')).data;
  assert.equal(linked.projects[0].openTaskCount, 1);
  assert.equal(linked.tasks.find((task) => task.title === 'Mit Chat').chatId, chat.id);
  const second = (await call('/tasks', 'POST', { title: 'Ohne Bezug', projectId: project.id })).data;
  await call(`/tasks/${second.id}`, 'PATCH', { status: 'done' });
  assert.equal((await call('/bootstrap')).data.projects[0].openTaskCount, 1);
  assert.equal((await call('/tasks/cleanup', 'POST', { projectId: project.id })).data.deleted, 1);
  const third = (await call('/tasks', 'POST', { title: 'Auch erledigt' })).data;
  await call(`/tasks/${third.id}`, 'PATCH', { status: 'done' });
  assert.equal((await call('/tasks/cleanup', 'POST', {})).data.deleted, 1);
  assert.equal((await call('/tasks/cleanup', 'POST', {})).data.deleted, 0);
  await call(`/chats/${chat.id}`, 'DELETE');
  const after = (await call('/bootstrap')).data;
  assert.equal(after.tasks.find((task) => task.title === 'Mit Chat').chatId, null);
});

test('project import restores chats, files and tasks with new ids and matches the project by name', async () => {
  const project = (await call('/projects', 'POST', { name: 'Umzug', color: 'mint', description: 'Backup' })).data;
  const headers = await pair();
  await call('/extension/snapshot', 'POST', sample, headers);
  const chat = (await call('/chats', 'POST', { title: 'Archivchat', projectId: project.id, revision: (await call('/live')).data.live.revision })).data;
  const data = Buffer.from('# Plan\n').toString('base64');
  const file = (await call('/files', 'POST', { path: 'docs/plan.md', mime: 'text/markdown', projectId: project.id, data })).data;
  const task = (await call('/tasks', 'POST', { title: 'Plan prüfen', projectId: project.id, chatId: chat.id })).data;
  const backup = (await call(`/projects/${project.id}/export`)).data;
  assert.equal(backup.tasks[0].chatId, chat.id);

  assert.equal((await call('/projects/import', 'POST', { format: 'kontext-project-v2' })).status, 400);
  assert.equal((await call('/projects/import', 'POST', {})).status, 400);

  const target = new Store();
  try {
    assert.throws(() => target.importProject({ format: 'kontext-project-v1' }), /Projektnamen/);
    const result = target.importProject(backup);
    assert.deepEqual(result.created, { chats: 1, files: 1, tasks: 1 });
    assert.deepEqual(result.skipped, { chats: 0, files: 0, tasks: 0 });
    const imported = target.project(result.project.id);
    assert.notEqual(imported.id, project.id);
    assert.deepEqual([imported.name, imported.color, imported.openTaskCount], ['Umzug', 'mint', 1]);
    const chats = target.chats();
    assert.notEqual(chats[0].id, chat.id);
    assert.deepEqual([chats[0].title, chats[0].projectId, chats[0].count], ['Archivchat', imported.id, 2]);
    const tasks = target.tasks();
    assert.notEqual(tasks[0].id, task.id);
    assert.deepEqual([tasks[0].chatId, tasks[0].projectId], [chats[0].id, imported.id]);
    const files = target.files();
    assert.notEqual(files[0].id, file.id);
    assert.equal(Buffer.from(target.file(files[0].id).data, 'base64').toString(), '# Plan\n');
    assert.equal((await call('/projects/import', 'POST', backup)).status, 201);
    const again = target.importProject(backup);
    assert.deepEqual(again.created, { chats: 1, files: 0, tasks: 0 });
    assert.deepEqual(again.skipped, { chats: 0, files: 1, tasks: 1 });
    assert.equal(again.project.id, imported.id);
    assert.deepEqual([target.projects().length, target.chats().length, target.tasks().length, target.files().length], [1, 1, 1, 1]);
    assert.equal(target.chats()[0].archive.versionCount, 1);
  } finally { target.close(); }
});

test('the desktop reports its version and finds newer releases without downloading anything', async () => {
  const version = (await call('/bootstrap')).data.version;
  assert.match(version, /^\d+\.\d+\.\d+$/);
  let requested;
  mockFetch = async (url, options) => {
    requested = { url, options };
    return Response.json({ tag_name: 'v99.0.0', html_url: 'https://github.com/fmaecos/Arena.ai-chat-and-Projekt-manager/releases/tag/v99.0.0',
      published_at: '2026-12-01T10:00:00Z', body: 'Neu: Aufgaben.',
      assets: [{ name: 'Kontext-99.0.0.AppImage', size: 1234, browser_download_url: 'https://github.com/fmaecos/Arena.ai-chat-and-Projekt-manager/releases/download/v99.0.0/Kontext-99.0.0.AppImage' },
        { name: 'Kontext Setup 99.0.0.exe', size: 4321, browser_download_url: 'https://github.com/fmaecos/Arena.ai-chat-and-Projekt-manager/releases/download/v99.0.0/Kontext%20Setup%2099.0.0.exe' }] });
  };
  const status = (await call('/update')).data;
  assert.equal(status.state, 'update');
  assert.deepEqual([status.current, status.latest], [version, '99.0.0']);
  // The runner's own platform decides which installer is offered, so both assets ship with the fixture.
  assert.equal(status.asset.name, process.platform === 'win32' ? 'Kontext Setup 99.0.0.exe' : 'Kontext-99.0.0.AppImage');
  assert.equal(status.asset.size, process.platform === 'win32' ? 4321 : 1234);
  assert.ok(status.download.startsWith('https://github.com/fmaecos/Arena.ai-chat-and-Projekt-manager/releases/download/v99.0.0/'));
  assert.match(requested.url, /^https:\/\/api\.github\.com\/repos\/.+\/releases\/latest$/);
  assert.equal(requested.options.redirect, 'error');
  mockFetch = async () => new Response('', { status: 404 });
  assert.equal((await call('/update')).data.state, 'none');
  mockFetch = async () => { throw Error('offline'); };
  assert.equal((await call('/update')).data.state, 'unknown');
});

test('the desktop loads a public site as Markdown into a project, the demo refuses', async () => {
  const project = (await call('/projects', 'POST', { name: 'Doku' })).data;
  const pages = {
    '/robots.txt': { type: 'text/plain', body: 'User-agent: *\nDisallow: /privat/\n' },
    '/': { type: 'text/html', body: '<html><head><title>Doku</title></head><body><h1>Start</h1><p>Hallo &amp; willkommen</p>'
      + '<a href="/einfuehrung">Einführung</a><a href="/privat/geheim">Privat</a><a href="https://fremd.example/">Fremd</a></body></html>' },
    '/einfuehrung': { type: 'text/html', body: '<html><head><title>Einführung</title></head><body><p>Erste Schritte.</p></body></html>' },
    '/privat/geheim': { type: 'text/html', body: '<html><body><p>Sperrzone</p></body></html>' },
  };
  mockFetch = async (url) => {
    const entry = pages[new URL(url).pathname];
    return new Response(entry ? entry.body : '', { status: entry ? 200 : 404, headers: { 'content-type': entry?.type || 'text/html' } });
  };
  const result = await call('/crawl', 'POST', { startUrl: 'https://doku.example/', projectId: project.id, prefix: 'doku/', maxPages: 5 });
  assert.equal(result.status, 201);
  assert.deepEqual(result.data.saved.map((page) => page.path).sort(), ['doku/einfuehrung.md', 'doku/index.md']);
  assert.deepEqual(result.data.blocked, ['https://doku.example/privat/geheim']);
  assert.equal(result.data.truncated, false);
  const listed = async () => (await call('/bootstrap')).data.files.filter((file) => file.projectId === project.id);
  const files = await listed();
  assert.equal(files.length, 2);
  assert.equal(files.every((file) => file.mime === 'text/markdown'), true);
  const stored = (await call(`/files/${files.find((file) => file.path === 'doku/index.md').id}`)).data.data;
  assert.match(Buffer.from(stored, 'base64').toString(), /^# Doku\n\nQuelle: https:\/\/doku\.example\/\n\n# Start\n\nHallo & willkommen/);
  const again = await call('/crawl', 'POST', { startUrl: 'https://doku.example/', projectId: project.id, prefix: 'doku/' });
  assert.deepEqual([again.data.saved.length, again.data.skipped.length], [0, 2]);
  assert.equal((await listed()).length, 2);
  // Local addresses, plain http and credentials in the URL are refused before anything is fetched.
  for (const startUrl of ['http://doku.example/', 'https://127.0.0.1:17654/', 'https://nas.local/', 'https://user:pw@doku.example/', 'ftp://doku.example/', '']) {
    const refused = await call('/crawl', 'POST', { startUrl, projectId: project.id });
    assert.equal(refused.status, 400, startUrl);
  }
  const demoPort = port + 1;
  const demoServer = createServer();
  await new Promise((resolve) => demoServer.listen(demoPort, '127.0.0.1', resolve));
  const demoService = createApi({ demo: true, port: demoPort, desktopToken });
  demoServer.on('request', demoService.handler);
  try {
    const response = await fetch(`http://127.0.0.1:${demoPort}/api/crawl`, { method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${desktopToken}` }, body: JSON.stringify({ startUrl: 'https://doku.example/' }) });
    assert.equal(response.status, 409);
    assert.match((await response.json()).error, /Desktop-App/);
  } finally {
    await new Promise((resolve) => { demoServer.close(resolve); demoServer.closeAllConnections(); });
    demoService.store.close();
  }
});
