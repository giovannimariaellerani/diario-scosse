// Disegna le icone. Uso: node tools/icons.mjs
import {createRequire} from 'module'; const {chromium} = createRequire(import.meta.url)('playwright');
const svg = (s, pad, r) => `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 100 100"><rect width="100" height="100" rx="${r}" fill="#0b1f4b"/><g transform="translate(50 50) scale(${pad}) translate(-50 -50)" fill="none" stroke="#ffc233" stroke-width="6.5" stroke-linejoin="round" stroke-linecap="round"><path d="M10 62H28L34 50 39 66 43 62"/><path d="M57 62L60 66 66 54 70 62H90"/><path d="M43 62L51 18 57 80 60 62" stroke="#f47a1f"/></g></svg>`;
const b = await chromium.launch(), p = await b.newPage();
for (const [f, s, pad, r] of [['icon-180', 180, 1, 0], ['icon-192', 192, 1, 22], ['icon-512', 512, 1, 22], ['icon-mask', 512, .74, 0]]) { await p.setViewportSize({width: s, height: s}); await p.setContent(`<style>*{margin:0}svg{display:block}</style>${svg(s, pad, r)}`); await p.screenshot({path: new URL(`../${f}.png`, import.meta.url).pathname, omitBackground: true}); }
await b.close();
