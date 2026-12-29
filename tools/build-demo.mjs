// Anteprima in un solo file con dati inventati. Uso: node tools/build-demo.mjs uscita.html (serve esbuild)
import {createRequire} from 'module'; import {readFile, writeFile} from 'fs/promises';
const esbuild = createRequire(process.env.ESBUILD_FROM || import.meta.url)('esbuild'), root = new URL('..', import.meta.url).pathname, rd = f => readFile(root + f);
const js = await esbuild.build({stdin: {contents: "import {start} from './app.js'; import {demo} from './tools/demo-data.js'; start(demo());", resolveDir: root}, bundle: true, format: 'iife', write: false, target: 'es2022', charset: 'utf8',
  plugins: [{name: 'demo', setup(b) { b.onLoad({filter: /config\.js$/}, () => ({contents: "export const PROJECT='',ENDPOINT='',DEMO=true;"})); }}]});
const esc = s => s.replace(/<\/script/gi, '<\\/script'), css = String(await rd('app.css')).replace('atkinson.woff2', 'data:font/woff2;base64,' + (await rd('atkinson.woff2')).toString('base64'));
await writeFile(process.argv[2], `<!DOCTYPE html>
<html lang="it"><head><meta charset="utf-8"><title>Diario delle scosse</title>
<meta name="claude:search" content="Anteprima di un diario per telefono in cui si segnano scosse di dolore: pulsante grande per l'ora, dettagli, chiusura della giornata, calendario, grafici e PDF. Tutti i dati sono inventati. Fascia blu navy, comandi blu oltremare, pulsanti giallo caldo e arancione.">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><style>${css}</style></head>
<body><div id="app"></div><div id="toast" role="status" aria-live="polite"></div><div id="tip" aria-hidden="true"></div>
<script>${esc(String(await rd('vendor/jspdf.umd.min.js')))}</script><script>${esc(js.outputFiles[0].text)}</script></body></html>`);
