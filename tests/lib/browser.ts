// Minimal headless-Chrome driver over the DevTools protocol (no extra deps).
import { spawn, type ChildProcess } from 'node:child_process';
import { createServer, type Server } from 'node:http';
import { mkdtempSync, readFileSync, rmSync, existsSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, extname, normalize } from 'node:path';

const CHROME = process.env.CHROME_BIN
  || ['/usr/bin/google-chrome-stable', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync)
  || 'google-chrome';

const TYPES: Record<string, string> = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.png': 'image/png', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.zip': 'application/zip',
};

/** Static server for a directory, plus optional in-memory overrides. */
export function serveDir(root: string, extra: Record<string, string | Uint8Array> = {}): Promise<{ url: string; server: Server }> {
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url || '/', 'http://x').pathname).replace(/^\/+/, '') || 'index.html';
    if (path in extra) {
      res.writeHead(200, { 'content-type': TYPES[extname(path)] || 'application/octet-stream' });
      res.end(extra[path]);
      return;
    }
    const file = normalize(join(root, path));
    if (!file.startsWith(normalize(root)) || !existsSync(file) || statSync(file).isDirectory()) {
      res.writeHead(404).end('not found');
      return;
    }
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' });
    res.end(readFileSync(file));
  });
  return new Promise((r) => server.listen(0, '127.0.0.1', () => {
    const addr = server.address();
    r({ url: `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`, server });
  }));
}

export interface Page {
  eval<T = unknown>(expr: string): Promise<T>;
  send(method: string, params?: object): Promise<Record<string, unknown>>;
  errors: string[];
  close(): Promise<void>;
}

export async function launch(): Promise<{ open(url: string, width?: number, height?: number): Promise<Page>; close(): void }> {
  const profile = mkdtempSync(join(tmpdir(), 'wm-chrome-'));
  const proc: ChildProcess = spawn(CHROME, [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', '--disable-gpu', 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'] });
  const wsBase: string = await new Promise((resolve, reject) => {
    let buf = '';
    const t = setTimeout(() => reject(new Error('Chrome did not start')), 15000);
    proc.stderr!.on('data', (d) => {
      buf += d;
      const m = buf.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (m) { clearTimeout(t); resolve(m[1]); }
    });
  });
  const httpBase = wsBase.replace(/^ws/, 'http').replace(/\/devtools\/.*$/, '');

  async function open(url: string, width = 1536, height = 746): Promise<Page> {
    const target = await (await fetch(`${httpBase}/json/new?about:blank`, { method: 'PUT' })).json();
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((r) => ws.addEventListener('open', r, { once: true }));
    let id = 0;
    const pending = new Map<number, (v: Record<string, unknown>) => void>();
    const errors: string[] = [];
    ws.addEventListener('message', (e) => {
      const m = JSON.parse(String(e.data));
      if (m.id && pending.has(m.id)) { pending.get(m.id)!(m.result || { error: m.error }); pending.delete(m.id); }
      if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params.exceptionDetails;
        errors.push(d.exception?.description || d.text);
      }
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
        errors.push(m.params.args.map((a: { value?: unknown; description?: string }) => a.value ?? a.description).join(' '));
      }
      if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') errors.push(m.params.entry.text);
    });
    const send = (method: string, params: object = {}) => new Promise<Record<string, unknown>>((r) => {
      const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params }));
    });
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Log.enable');
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    const loaded = new Promise<void>((r) => {
      const h = (e: MessageEvent) => { if (JSON.parse(String(e.data)).method === 'Page.loadEventFired') { ws.removeEventListener('message', h); r(); } };
      ws.addEventListener('message', h);
    });
    await send('Page.navigate', { url });
    await loaded;
    return {
      errors,
      send,
      async eval<T>(expr: string): Promise<T> {
        const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }) as
          { result?: { value?: T }; exceptionDetails?: { exception?: { description?: string }; text?: string } };
        if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
        return r.result?.value as T;
      },
      async close() { await send('Page.close'); ws.close(); },
    };
  }

  return {
    open,
    close() { proc.kill(); try { rmSync(profile, { recursive: true, force: true }); } catch { /* chrome may still hold files */ } },
  };
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
