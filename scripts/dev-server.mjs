#!/usr/bin/env node
// Startet Vite erst, wenn Port 5173 wirklich frei ist.
//
// Hintergrund: Wird `npm run dev` beendet, beendet npm nur die eigene Shell. Der bereits
// gestartete `vite`-Prozess kann als Waise weiterlaufen und Port 5173 halten. Der naechste
// Start scheitert dann mit EADDRINUSE: die Preview leuchtet kurz gruen und faellt sofort auf
// rot, weil unter der festen Adresse nichts mehr antwortet. Statt hart zu scheitern, beendet
// dieses Skript einen verwaisten Vite-Prozess selbst und startet danach normal.
import { execFileSync, spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';

const PORT = Number(process.env.PORT || 5173);
const root = fileURLToPath(new URL('..', import.meta.url));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function portFree() {
  return new Promise((resolve) => {
    const probe = createServer();
    probe.unref();
    probe.once('error', () => resolve(false));
    probe.listen(PORT, '0.0.0.0', () => probe.close(() => resolve(true)));
  });
}

// Liest den Listener aus `ss` (Linux) oder `lsof` (macOS). Gibt null zurueck, wenn der
// Port von einem fremden Programm gehalten wird, das wir nicht anfassen duerfen.
function ownerPid() {
  try {
    const out = execFileSync('ss', ['-ltnpH', `sport = :${PORT}`], { encoding: 'utf8' });
    const pid = out.match(/pid=(\d+)/)?.[1];
    if (!pid) return { pid: null, vite: false };
    const cmd = execFileSync('ps', ['-o', 'cmd=', '-p', pid], { encoding: 'utf8' });
    return { pid: Number(pid), vite: /vite/.test(cmd) };
  } catch { /* ss fehlt */ }
  try {
    const out = execFileSync('lsof', ['-ti', `tcp:${PORT}`, '-sTCP:LISTEN'], { encoding: 'utf8' });
    const pid = Number(out.trim().split('\n')[0]);
    if (!pid) return { pid: null, vite: false };
    const cmd = execFileSync('ps', ['-o', 'cmd=', '-p', String(pid)], { encoding: 'utf8' });
    return { pid, vite: /vite/.test(cmd) };
  } catch { return { pid: null, vite: false }; }
}

async function freePort() {
  if (await portFree()) return true;
  const owner = ownerPid();
  // Nur einen eigenen, verwaisten Vite-Prozess beenden, nie ein fremdes Programm.
  if (!owner.pid || !owner.vite) return portFree();
  for (const signal of ['SIGTERM', 'SIGKILL']) {
    try { process.kill(owner.pid, signal); } catch { return portFree(); }
    for (let i = 0; i < 20; i++) { await sleep(150); if (await portFree()) return true; }
  }
  return portFree();
}

if (!await freePort()) {
  const owner = ownerPid();
  console.error(`Port ${PORT} ist belegt${owner.pid ? ` (PID ${owner.pid})` : ''}. Beende das Programm und starte erneut.`);
  process.exit(1);
}

const child = spawn(process.execPath, [new URL('../node_modules/vite/bin/vite.js', import.meta.url).pathname],
  { cwd: root, stdio: 'inherit', env: process.env });

// Ein Abbruch muss den echten Vite-Prozess mitnehmen, sonst entsteht genau die Waise,
// die den naechsten Start blockiert.
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => child.kill(signal));
child.on('exit', (code, signal) => process.exit(signal ? 0 : code ?? 0));
