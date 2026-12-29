// Server locale per le prove: serve l'app in /diario-scosse/ collegata all'emulatore di Firestore.
import http from 'http'; import {readFile} from 'fs/promises'; import {extname, join} from 'path';
const root = new URL('..', import.meta.url).pathname, T = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json'};
export const serve = (port, emu = 'http://127.0.0.1:8085') => new Promise(ok => {
  const s = http.createServer(async (q, r) => {
    let p = decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/^\/diario-scosse\//, ''); if (!p) p = 'index.html';
    try { let b = await readFile(join(root, p));
      if (emu && p === 'config.js') b = String(b).replace("PROJECT = ''", "PROJECT = 'demo-prova'").replace(/PROJECT = '[^']*'/, "PROJECT = 'demo-prova'").replace('https://firestore.googleapis.com', emu);
      if (emu && p === 'index.html') b = String(b).replace('https://firestore.googleapis.com', emu);
      r.writeHead(200, {'Content-Type': T[extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-store'}); r.end(b);
    } catch { r.writeHead(404); r.end(); }
  }).listen(port, '127.0.0.1', () => ok(s));
});
if (process.argv[1] === new URL(import.meta.url).pathname) serve(+process.argv[2] || 8090);
