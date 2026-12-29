// Prova completa su due telefoni simulati (chi scrive, chi legge) con l'emulatore di Firestore su 127.0.0.1:8085.
import {createRequire} from 'module'; import assert from 'node:assert/strict'; import {readFile, mkdir} from 'fs/promises'; import {serve} from './serve.mjs';
const {chromium, devices} = createRequire(import.meta.url)('playwright');
const OUT = process.env.OUT || '/tmp/diario-prova'; await mkdir(OUT, {recursive: true});
const EMU = 'http://127.0.0.1:8085', ROOT = 'projects/demo-prova/databases/(default)/documents', BASE = 'http://127.0.0.1:8090/diario-scosse/';
const srv = await serve(8090), br = await chromium.launch(), errs = [];
const ok = m => console.log('ok  ' + m);
const post = (p, b, hd) => fetch(`${EMU}/v1/${p}`, {method: 'POST', headers: {'Content-Type': 'application/json', ...hd}, body: JSON.stringify(b)});
const phone = async (name, dev, over = {}) => { const c = await br.newContext({...devices[dev], locale: 'it-IT', timezoneId: 'Europe/Rome', acceptDownloads: true, ...over}); const p = await c.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', e => errs.push(name + ': ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_INTERNET_DISCONNECTED|Failed to load/.test(m.text())) errs.push(name + ': ' + m.text()); }); return [c, p]; };
const status = (p, re) => p.waitForFunction(s => new RegExp(s).test(document.querySelector('#status')?.textContent || ''), re.source);
const noJunk = async p => { const t = await p.evaluate(() => document.body.innerText); assert.ok(!/\b(null|undefined|false|true|NaN|\[object)\b/.test(t), 'testo di servizio visibile: ' + (t.match(/.*\b(null|undefined|false|true|NaN)\b.*/) || [''])[0]); };
const noScroll = async (p, w) => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'scorrimento orizzontale in ' + w);
try {
  // Regole dell'archivio
  const good = 'A'.repeat(43), w = (d, f, t) => ({writes: [{update: {name: `${ROOT}/diari/${d}/voci/x`, fields: f}, ...(t ? {updateTransforms: [{fieldPath: 's', setToServerValue: 'REQUEST_TIME'}]} : {})}]});
  const C = {c: {stringValue: 'abc'}}, st = async r => (await r).status;
  assert.equal(await st(post(`${ROOT}:commit`, w(good, C, true))), 200);
  assert.equal(await st(post(`${ROOT}:commit`, w('corto', C, true))), 403);
  assert.equal(await st(post(`${ROOT}:commit`, w(good, C, false))), 403);
  assert.equal(await st(post(`${ROOT}:commit`, w(good, {...C, altro: {stringValue: 'x'}}, true))), 403);
  assert.equal(await st(post(`${ROOT}:commit`, w(good, {c: {stringValue: 'x'.repeat(20001)}}, true))), 403);
  assert.equal(await st(post(`${ROOT}:runQuery`, {structuredQuery: {from: [{collectionId: 'voci', allDescendants: true}]}})), 403);
  assert.equal(await st(post(`${ROOT}:runQuery`, {structuredQuery: {from: [{collectionId: 'diari'}]}})), 403);
  assert.equal(await st(fetch(`${EMU}/v1/${ROOT}/diari`)), 403);
  ok('regole: si entra solo con l’indirizzo segreto, nessun elenco dei diari');

  // Chi scrive
  const [ca, a] = await phone('lei', 'Pixel 5'); await a.goto(BASE); await a.screenshot({path: OUT + '/1-inizio.png'});
  await a.click('#start'); await status(a, /Aggiornato/); await a.click('#sh'); await a.click('#sh'); await a.click('#shf');
  assert.equal(await a.locator('.big b').textContent(), '3'); await a.click('#toast button');
  await a.waitForFunction(() => document.querySelector('.big b').textContent === '2'); await a.click('#shf');
  await a.waitForFunction(() => document.querySelector('.big b').textContent === '3'); assert.equal(await a.locator('.ep').count(), 1);
  await a.screenshot({path: OUT + '/2-oggi.png', fullPage: true}); ok('scossa adesso: somma, distingue le molto forti, si annulla');
  await a.click('text=Aggiungi i dettagli'); await a.click('.chips button:has-text("Pranzo")'); await a.click('.chips button:has-text("Mimica facciale")'); await a.click('.chips button:has-text("Masticare")'); await a.click('#n-5'); await noJunk(a); await a.click('#mx-9');
  await a.click('summary:has-text("Altri dettagli")'); await a.click('#mn-4'); assert.ok(await a.locator('#mn-10').isDisabled()); await a.fill('#e-note', 'Nota riservata però'); await a.screenshot({path: OUT + '/3-dettagli.png'});
  await a.evaluate(() => { document.querySelector('.sheet').scrollTop = 0; }); await a.screenshot({path: OUT + '/3-dettagli-alto.png'});
  await a.click('#e-save'); await a.waitForSelector('.ep:has-text("8 scosse, 1 molto forte")'); assert.equal(await a.locator('.ep .badge').textContent(), '9'); ok('dettagli: pranzo, 8 scosse, 1 molto forte, massima 9, minima 4');
  await a.click('#add'); await noJunk(a); await a.click('.chips button:has-text("Telefonata")'); await a.click('dialog .round'); await a.click('text=Non salvare'); await a.waitForSelector('dialog', {state: 'detached'}); assert.equal(await a.locator('.ep').count(), 1);
  await a.click('#add'); await a.click('#act-add'); await a.fill('#p1', 'Yoga'); await a.click('.ask .main'); await a.click('#trig-add'); await a.fill('#p1', 'Sbadiglio'); await a.click('.ask .main'); await a.click('#mx-4'); await a.click('#e-save'); await a.waitForSelector('.ep:has-text("Yoga")'); ok('voci personali e uscita senza salvare');
  await a.click('#close'); await noJunk(a); await a.click('#imp-4'); await a.click('#mlc-ok'); await a.click('#mls-no'); assert.ok(await a.locator('.meal:has-text("Pranzo")').textContent().then(t => /già nel diario/.test(t))); await a.click('#bg-si'); await a.click('#bg-3'); await a.screenshot({path: OUT + '/4-giornata.png'}); await a.click('#d-save'); await a.waitForSelector('text=Giornata chiusa'); await status(a, /Aggiornato/); ok('chiusura della giornata');

  // Nell'archivio c'è solo testo cifrato
  const adm = await (await post(`${ROOT}:runQuery`, {structuredQuery: {from: [{collectionId: 'voci', allDescendants: true}]}}, {Authorization: 'Bearer owner'})).json(), raw = JSON.stringify(adm);
  assert.ok(adm.filter(x => x.document).length >= 4); for (const s of ['Pranzo', 'Nota', 'Mimica', 'Yoga', '"n"']) assert.ok(!raw.includes(s), s); const secret = await a.evaluate(async () => (await import('./store.js')).get('secret')); assert.ok(!raw.includes(secret)); ok('archivio: nessun testo leggibile e nessuna chiave');

  // Chi legge
  const [cb, b] = await phone('tu', 'iPhone 13', {defaultBrowserType: 'chromium'}); await b.goto(BASE + '#vedi=' + secret); await b.waitForSelector('.ep:has-text("Pranzo")');
  assert.equal(await b.locator('#sh, #close, #add').count(), 0); assert.ok(b.url().includes('#vedi='), 'su iPhone il link resta per Aggiungi a Home'); assert.equal(await b.locator('#manifest').count(), 0); await b.screenshot({path: OUT + '/5-lettore.png', fullPage: true}); ok('chi legge vede tutto e non può scrivere');
  await b.reload(); await b.waitForSelector('.ep:has-text("Pranzo")'); assert.equal(await b.locator('dialog').count(), 0);

  // Senza rete
  await a.waitForFunction(async () => !!(await navigator.serviceWorker.ready).active); await a.waitForTimeout(800); await ca.setOffline(true); await a.reload(); await a.waitForSelector('#sh'); await a.click('#sh'); await status(a, /da inviare/); assert.equal(await a.locator('.ep').count(), 3); await a.screenshot({path: OUT + '/6-senza-rete.png'});
  await ca.setOffline(false); await a.evaluate(() => dispatchEvent(new Event('online'))); await status(a, /Aggiornato/); await b.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await b.waitForFunction(() => document.querySelectorAll('.ep').length === 3); ok('senza rete si apre e si scrive, poi si allinea da sola');

  // Modifica ed eliminazione arrivano a chi legge
  await a.click('.ep:has-text("Yoga")'); await a.click('text=Elimina episodio'); await status(a, /Aggiornato/); await a.waitForTimeout(900); await status(a, /Aggiornato/); await b.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await b.waitForFunction(() => document.querySelectorAll('.ep').length === 2); ok('le eliminazioni si propagano');

  // File
  await b.click('#nav-graf'); await b.waitForSelector('.cols svg'); let [dl] = await Promise.all([b.waitForEvent('download'), b.click('#pdf')]); await dl.saveAs(OUT + '/prova.pdf'); assert.equal(String(await readFile(OUT + '/prova.pdf')).slice(0, 5), '%PDF-');
  [dl] = await Promise.all([b.waitForEvent('download'), b.click('text=Episodi per Excel')]); await dl.saveAs(OUT + '/episodi.csv'); assert.ok(String(await readFile(OUT + '/episodi.csv')).includes('Pranzo;8;;1;9;4;"')||String(await readFile(OUT + '/episodi.csv')).includes('Pranzo;8;;1;9;4;Mimica facciale, Masticare')); ok('PDF ed Excel si scaricano dal telefono di chi legge');

  // Eventi e unione di episodi vicini
  await a.click('#nav-altro'); await a.click('main button:has-text("Aggiungi")'); await noJunk(a); await a.click('.chips button:has-text("Esame")'); await a.fill('#v-n', 'Risonanza'); await a.click('dialog .main'); await a.waitForSelector('.ep:has-text("Risonanza")'); await a.click('.ep:has-text("Risonanza")'); await noJunk(a); await a.click('text=Elimina'); await a.click('#toast button'); await a.waitForSelector('.ep:has-text("Risonanza")');
  await a.click('#nav-oggi'); await a.click('.ep.todo'); await a.click('text=Unisci all’episodio'); await a.waitForSelector('.ep:has-text("9 scosse, 1 molto forte")'); assert.equal(await a.locator('.ep').count(), 1); await a.click('#toast button'); await a.waitForFunction(() => document.querySelectorAll('.ep').length === 2); ok('eventi, unione di due episodi e annulla');

  // Copia di sicurezza e secondo telefono per scrivere
  await a.click('#nav-altro'); [dl] = await Promise.all([a.waitForEvent('download'), a.click('text=Salva una copia')]); await dl.saveAs(OUT + '/copia.json');
  const [cc, c] = await phone('terzo', 'Pixel 5'); await c.goto(BASE); await c.click('#start'); await c.click('#nav-altro'); await c.setInputFiles('input[type=file]', OUT + '/copia.json'); await c.click('#nav-oggi'); await c.waitForSelector('.ep:has-text("Pranzo")'); assert.equal(await c.locator('.ep').count(), 2); await cc.close(); ok('copia di sicurezza: salva e recupera');
  const [cd, d] = await phone('nuovo telefono', 'Pixel 5'); await d.goto(BASE + '#scrivi=' + secret); await d.waitForSelector('.ep:has-text("Pranzo")'); assert.ok(!d.url().includes(secret)); await d.waitForSelector('#sh'); ok('secondo telefono per scrivere');
  for (const t of ['oggi', 'cal', 'graf', 'altro']) { await d.setViewportSize({width: 360, height: 740}); await d.click('#nav-' + t); await d.waitForTimeout(80); await noScroll(d, t); await noJunk(d); } ok('nessuno scorrimento orizzontale a 360 px');

  // Cancellazione totale
  await a.click('text=Cancella tutto il diario'); await a.click('.ask .danger'); await a.waitForSelector('#start'); await b.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await b.waitForFunction(async () => (await (await import('./store.js')).all()).length === 0); ok('cancella tutto: sparisce anche dall’archivio e da chi legge');
  assert.deepEqual(errs, []); ok('nessun errore in pagina'); await cd.close(); await cb.close();
} catch (e) { console.log('ERRORE', e.stack); console.log(errs); for (const c of br.contexts()) for (const p of c.pages()) await p.screenshot({path: `${OUT}/errore-${Math.random().toString(36).slice(2, 5)}.png`}); process.exitCode = 1; }
await br.close(); srv.close();
