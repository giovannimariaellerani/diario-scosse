import * as M from './model.js';
import * as DB from './store.js';
import * as Net from './sync.js';
import {pdf, itDate} from './report.js';
import {DEMO} from './config.js';

const $ = s => document.querySelector(s), app = $('#app'), toastEl = $('#toast'), tip = $('#tip');
const NS = 'http://www.w3.org/2000/svg';

// Costruisce elementi: i testi passano sempre come testo, mai come HTML.
function h(tag, props, ...kids) {
  const svg = tag.startsWith('svg:'), el = svg ? document.createElementNS(NS, tag.slice(4)) : document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style') for (const [a, b] of Object.entries(v)) el.style.setProperty(a, b);
    else if (k === 'value') el.value = v; else if (k === 'checked') el.checked = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(9).filter(x => x != null && x !== false && x !== '').map(x => x instanceof Node ? x : String(x)));
  return el;
}
const ICON = {
  oggi: 'M2 13h4l2-8 4 15 3-11 1.5 4H22', cal: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4', graf: 'M5 20V12M12 20V4M19 20V9', altro: 'M4 7h16M4 12h16M4 17h16',
  bolt: 'M13 2 5 13.5h6L10 22l9-12.5h-6.5z', plus: 'M12 5v14M5 12h14', x: 'M6 6l12 12M18 6 6 18', prev: 'M15 5l-7 7 7 7', next: 'M9 5l7 7-7 7', eye: 'M2 12s3.8-6 10-6 10 6 10 6-3.8 6-10 6S2 12 2 12zM12 9.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5z',
};
const fill = (el, ...kids) => el.replaceChildren(...kids.flat(9).filter(x => x != null && x !== false && x !== ''));
const icon = (k, cls) => h('svg:svg', {viewBox: '0 0 24 24', class: 'i ' + (cls || ''), 'aria-hidden': 'true'}, h('svg:path', {d: ICON[k]}));
const btn = (label, onclick, cls, p) => h('button', {type: 'button', class: cls, onclick, ...p}, label);

const S = {recs: new Map(), role: null, secret: null, k: null, cursor: '', syncAt: 0, net: 'ok', tab: 'oggi', month: '', day: '', period: '30', from: '', to: '', notes: true, stored: true};
const now = () => new Date(), today = () => M.ymd(now());
const list = t => [...S.recs.values()].map(r => r.rec).filter(r => r.t === t && !r.del);
const every = () => [...S.recs.values()].map(r => r.rec).filter(r => !r.del);
const epsOf = d => list('ep').filter(e => e.d === d).sort((a, b) => a.h.localeCompare(b.h));
const dayOf = d => { const r = S.recs.get('day-' + d)?.rec; return r && !r.del ? r : null; };
const cfg = () => S.recs.get('cfg')?.rec || {id: 'cfg', t: 'cfg', acts: [], trigs: []};
const mine = () => S.role === 'scrivi';

/* ---------- salvataggio e sincronizzazione ---------- */
async function save(...recs) {
  const rows = recs.map(r => { const old = S.recs.get(r.id)?.rec.up || 0, rec = {...r, up: Math.max(Date.now(), old + 1)}; const row = {id: r.id, rec, dirty: true}; S.recs.set(r.id, row); return row; });
  render();
  try { await DB.put(rows); } catch { toast('Il telefono non è riuscito a salvare. Libera un po’ di spazio e riprova.'); }
  later();
}
const remove = r => save({id: r.id, t: r.t, d: r.d, del: true});
let timer, busy = false;
const later = () => { clearTimeout(timer); timer = setTimeout(sync, 700); };
const dirty = () => [...S.recs.values()].filter(r => r.dirty);

async function sync() {
  if (!Net.online() || !S.role || busy || DEMO) return;
  busy = true; let changed = false;
  try {
    S.k ||= await Net.keys(S.secret);
    const out = mine() ? dirty() : [];
    if (out.length) {
      await Net.push(S.k, out.map(r => r.rec));
      const done = [];
      for (const r of out) { const cur = S.recs.get(r.id); if (cur && cur.rec.up === r.rec.up) { cur.dirty = false; done.push(cur); } }
      await DB.put(done);
    }
    const {recs, last} = await Net.pull(S.k, S.cursor), put = [], wipe = recs.find(r => r.t === 'wipe');
    if (wipe && wipe.at > (await DB.get('wiped') || 0)) {
      for (const [id, r] of S.recs) if ((r.rec.up || 0) <= wipe.at) S.recs.delete(id);
      const keep = [...S.recs.values()]; await DB.clear(); await DB.put(keep); await persist(); await DB.set('wiped', wipe.at); changed = true;
    }
    for (const rec of recs) {
      if (rec.t === 'wipe' || (wipe && rec.up <= wipe.at)) continue;
      if (M.newer(S.recs.get(rec.id)?.rec, rec)) { const row = {id: rec.id, rec, dirty: false}; S.recs.set(rec.id, row); put.push(row); }
    }
    if (put.length) { await DB.put(put); changed = true; }
    S.cursor = last; S.syncAt = Date.now(); await DB.set('cursor', last); await DB.set('syncAt', S.syncAt);
    S.net = 'ok';
  } catch (e) { S.net = e.status ? 'errore' : 'rete'; console.warn('Sincronizzazione non riuscita:', e.message); }
  busy = false;
  if (changed) render(); else paintStatus();
  if (S.net === 'ok' && mine() && dirty().length) later();
}
const persist = async () => { await DB.set('role', S.role); await DB.set('secret', S.secret); await DB.set('cursor', S.cursor); };

function statusText() {
  if (DEMO) return 'Anteprima, i dati sono inventati';
  if (!S.stored) return 'Attenzione: questo browser non conserva i dati';
  if (!Net.online()) return 'Salvato su questo telefono';
  const n = mine() ? dirty().length : 0, at = S.syncAt ? new Date(S.syncAt) : null;
  const when = at ? (M.ymd(at) === today() ? 'alle ' + M.hm(at) : 'il ' + itDate(M.ymd(at), {day: 'numeric', month: 'long'}) + ' alle ' + M.hm(at)) : '';
  if (S.net === 'errore') return 'L’archivio online non risponde. I dati sono al sicuro sul telefono';
  if (S.net === 'rete') return n ? `Senza rete: ${M.plural(n, 'voce', 'voci')} da inviare` : `Senza rete${when ? ', aggiornato ' + when : ''}`;
  if (n) return 'Invio in corso';
  return when ? 'Aggiornato ' + when : 'Collegamento in corso';
}
const paintStatus = () => { const e = $('#status'); if (e) e.textContent = statusText(); };

/* ---------- avvisi e finestre ---------- */
let toastT;
function toast(msg, undo) {
  clearTimeout(toastT);
  toastEl.replaceChildren(h('span', {}, msg), ...(undo ? [btn('Annulla', () => { toastEl.className = ''; undo(); })] : []));
  const top = [...document.querySelectorAll('dialog[open]')].at(-1); (top || document.body).append(toastEl);
  toastEl.className = 'on'; toastT = setTimeout(() => { toastEl.className = ''; }, undo ? 7000 : 4000);
}
function dialog(cls, title, build, onCancel) {
  const body = h('div', {class: 'dbody'}), d = h('dialog', {class: cls, 'aria-label': title});
  const close = v => { d.returnValue = ''; d.result = v; d.close(); };
  const tryClose = async () => { if (!onCancel || await onCancel()) close(null); };
  d.append(h('header', {}, h('h2', {}, title), btn(icon('x'), tryClose, 'round', {'aria-label': 'Chiudi'})), body);
  d.addEventListener('cancel', e => { if (e.target !== d) return; e.preventDefault(); tryClose(); });
  document.body.append(d); build(body, close); d.showModal(); d.querySelector('h2').tabIndex = -1; d.querySelector('h2').focus({preventScroll: true});
  return new Promise(ok => d.addEventListener('close', () => { if (d.contains(toastEl)) document.body.append(toastEl); d.remove(); ok(d.result ?? null); }));
}
const ask = (title, text, actions) => dialog('ask', title, (b, close) => b.append(h('p', {}, text), h('div', {class: 'stack'}, actions.map(([l, v, c]) => btn(l, () => close(v), c)))));
const prompt1 = (title, label) => dialog('ask', title, (b, close) => {
  const i = h('input', {id: 'p1', maxlength: 30, autocomplete: 'off'});
  b.append(h('form', {class: 'stack', onsubmit: e => { e.preventDefault(); const v = i.value.trim(); if (v) close(v); }}, h('label', {for: 'p1'}, label), i, h('button', {class: 'main'}, 'Aggiungi')));
  setTimeout(() => i.focus(), 60);
});

/* ---------- pezzi ripetuti ---------- */
const scale = (id, val, a, b, pick, max = 99) => h('div', {class: 'scale' + (b - a === 10 ? ' eleven' : ''), role: 'group', 'aria-labelledby': id + '-l'},
  M.range1(a, b).map(v => btn(v, () => pick(v === val ? null : v), 'b' + (v ? M.band(v) : 0), {id: `${id}-${v}`, 'aria-pressed': String(v === val), disabled: v > max})));
const chips = (id, items, sel, pick, extra) => h('div', {class: 'chips', role: 'group', 'aria-labelledby': id + '-l'},
  items.map((t, i) => btn(t, () => pick(t), '', {id: `${id}-${i}`, 'aria-pressed': String(sel.includes(t))})), extra && btn([icon('plus'), 'Altro'], extra, 'add', {id: id + '-add'}));
const field = (id, label, hint, ...kids) => h('section', {class: 'field'}, h('h3', {id: id + '-l'}, label), hint && h('p', {class: 'hint'}, hint), kids);
const badge = m => h('span', {class: 'badge b' + M.band(m), title: m == null ? 'Intensità da indicare' : 'Intensità massima ' + m}, m ?? '?');
const forti = n => `${M.num(n)} molto ${n === 1 ? 'forte' : 'forti'}`;
const epCount = e => `${e.approx ? 'circa ' : ''}${M.scosse(e.n)}`;

function epRow(e) {
  const bits = [e.trig.join(', '), e.min != null && e.min !== e.max ? `intensità da ${e.min} a ${e.max ?? '?'}` : '', e.dur ? e.dur.toLowerCase() : '', e.eye ? 'occhio lacrimante o rosso' : ''].filter(Boolean).join(' · ');
  const inner = [h('time', {}, e.h), h('div', {class: 'grow'}, h('strong', {}, e.act || 'Attività da indicare'), h('span', {}, epCount(e), e.f ? `, ${forti(e.f)}` : ''), bits && h('small', {}, bits), e.note && h('small', {class: 'note'}, e.note)), badge(e.max)];
  return h('li', {}, mine() ? h('button', {type: 'button', class: 'ep' + (M.isDone(e) ? '' : ' todo'), onclick: () => editEp(e), id: 'ep-' + e.id}, inner) : h('div', {class: 'ep'}, inner));
}
function daySummary(d) {
  const r = dayOf(d), eps = epsOf(d), out = [];
  if (r?.none && !eps.length) out.push(['Scosse', 'nessuna']);
  if (r?.impact != null) out.push(['Interferenza con la giornata', `${r.impact} su 10`]);
  const ms = M.MEALS.map(([k, n]) => [n, M.mealState({eps, day: r}, k, n)]).filter(x => x[1]);
  if (r && ms.length) out.push(['Pasti', ms.map(([n, s]) => `${n.toLowerCase()} ${{ok: 'tranquillo', sc: 'con scosse', no: 'saltato o cambiato'}[s]}`).join(', ')]);
  if (r?.bg != null) out.push(['Dolore di fondo', r.bg ? `${r.bg} su 10${r.bgDur ? ', ' + r.bgDur.toLowerCase() : ''}` : 'no']);
  if (r?.sleep) out.push(['Sonno', r.sleep.toLowerCase()]); if (r?.mood) out.push(['Umore', r.mood.toLowerCase()]); if (r?.note) out.push(['Nota', r.note]);
  for (const e of list('ev').filter(e => e.d === d)) out.push([e.kind, e.note || 'senza nota']);
  return out.length ? h('dl', {class: 'facts'}, out.map(([a, b]) => h('div', {}, h('dt', {}, a), h('dd', {}, b)))) : null;
}

/* ---------- scheda episodio ---------- */
function editEp(src, isNew) {
  const e = structuredClone(src); let touched = false;
  const before = list('ep').filter(x => x.id !== e.id && x.d === e.d && x.h <= e.h).sort((a, b) => b.h.localeCompare(a.h))[0];
  const mins = t => +t.slice(0, 2) * 60 + +t.slice(3);
  const near = !isNew && before && mins(e.h) - mins(before.h) <= 120 ? before : null;
  let done;
  const finish = async close => {
    if (!e.d || !e.h) return toast('Indica giorno e ora.');
    if (M.ymd(now()) < e.d) return toast('Il giorno è nel futuro.');
    e.open = false; M.fixEp(e); done = true; close(true); await save(e); toast(M.isDone(e) ? 'Episodio salvato' : 'Salvato. Potrai completarlo dopo');
  };
  let closer;
  dialog('sheet', isNew ? 'Nuovo episodio' : 'Dettagli dell’episodio', (body, close) => {
    closer = close;
    const set = (k, v) => { touched = true; e[k] = v; M.fixEp(e); draw(); };
    const stepper = (id, k, min, max, big) => h('div', {class: 'stepper'}, btn('−', () => set(k, Math.max(min, e[k] - 1)), '', {id: id + '-m', 'aria-label': 'Una in meno', disabled: e[k] <= min}),
      h('input', {id, type: 'number', inputmode: 'numeric', min, max, value: e[k], 'aria-labelledby': id + '-l', onfocus: ev => ev.target.select(), onchange: ev => set(k, ev.target.value === '' ? min : +ev.target.value)}),
      btn('+', () => set(k, Math.min(max, e[k] + 1)), '', {id: id + '-p', 'aria-label': 'Una in più', disabled: e[k] >= max}), big && btn('+5', () => set(k, Math.min(max, e[k] + 5)), '', {id: id + '-5', 'aria-label': 'Cinque in più'}));
    const custom = async (key, use) => { const v = await prompt1('Aggiungi una voce', 'Come vuoi chiamarla?'); if (!v) return; const c = structuredClone(cfg()); if (![...M.ACTS, ...M.TRIGS, ...c[key]].includes(v)) { c[key].push(v); await save(c); } use(v); };
    const pickTrig = t => set('trig', e.trig.includes(t) ? e.trig.filter(x => x !== t) : t === M.SPONT ? [t] : [...e.trig.filter(x => x !== M.SPONT), t]);
    let more = !!(e.dur || e.eye || e.note || e.min != null);
    function draw() {
      const f = document.activeElement?.id, acts = [...new Set([...M.ACTS, ...cfg().acts, ...(e.act ? [e.act] : [])])], trigs = [...new Set([...M.TRIGS, ...cfg().trigs, ...e.trig.filter(t => t !== M.SPONT)]), M.SPONT];
      fill(body,
        h('div', {class: 'two'}, h('label', {}, 'Giorno', h('input', {id: 'e-d', type: 'date', value: e.d, max: today(), onchange: ev => { touched = true; e.d = ev.target.value; }})), h('label', {}, 'Ora', h('input', {id: 'e-h', type: 'time', value: e.h, onchange: ev => { touched = true; e.h = ev.target.value; }}))),
        field('act', 'Che cosa stavi facendo?', '', chips('act', acts, [e.act], t => set('act', e.act === t ? '' : t), () => custom('acts', v => set('act', v)))),
        field('trig', 'Che cosa l’ha scatenata?', 'Anche più di una risposta', chips('trig', trigs, e.trig, pickTrig, () => custom('trigs', v => { if (!e.trig.includes(v)) pickTrig(v); }))),
        field('n', 'Quante scosse in tutto?', '', h('div', {class: 'inline'}, stepper('n', 'n', 1, 999, true), h('label', {class: 'tick'}, h('input', {id: 'e-ap', type: 'checkbox', checked: e.approx, onchange: ev => { touched = true; e.approx = ev.target.checked; }}), 'Conteggio approssimativo'))),
        field('f', 'Di queste, quante molto forti?', '', stepper('f', 'f', 0, e.n)),
        field('mx', 'Intensità della più forte', '1 appena percepita, 10 la peggiore immaginabile', scale('mx', e.max, 1, 10, v => set('max', v))),
        h('details', {class: 'more', open: more, ontoggle: ev => { more = ev.target.open; }}, h('summary', {}, 'Altri dettagli'),
          field('mn', 'Intensità della più lieve', '', scale('mn', e.min, 1, 10, v => set('min', v), e.max ?? 99)),
          field('du', 'Quanto dura ogni scossa', '', chips('du', M.DURS, [e.dur], t => set('dur', e.dur === t ? '' : t))),
          h('label', {class: 'tick'}, h('input', {id: 'e-eye', type: 'checkbox', checked: e.eye, onchange: ev => { touched = true; e.eye = ev.target.checked; }}), 'L’occhio lacrimava o era rosso'),
          h('label', {class: 'full'}, 'Nota', h('textarea', {id: 'e-note', rows: 3, maxlength: 1500, oninput: ev => { touched = true; e.note = ev.target.value; }}, e.note))),
        near && btn(`Unisci all’episodio delle ${near.h}${near.act ? ', ' + near.act.toLowerCase() : ''}`, async () => { done = true; close(true); const a = structuredClone(near), b = structuredClone(src); await save(M.mergeEps(near, e), {id: e.id, t: 'ep', d: e.d, del: true}); toast('Episodi uniti', () => save(a, b)); }, 'quiet wide'),
        !isNew && btn('Elimina episodio', async () => { done = true; close(true); await remove(e); toast('Episodio eliminato', () => save(src)); }, 'quiet wide danger'),
        h('footer', {}, btn('Salva', () => finish(close), 'main wide', {id: 'e-save'})));
      if (f) document.getElementById(f)?.focus({preventScroll: true});
    }
    draw();
  }, async () => {
    if (!touched || done) return true;
    const r = await ask('Salvare le modifiche?', 'Hai cambiato qualcosa in questo episodio.', [['Salva', 'si', 'main'], ['Non salvare', 'no', 'quiet']]);
    if (r === 'si') { finish(closer); return false; }
    return r === 'no';
  });
}

/* ---------- chiusura della giornata ---------- */
function editDay(d) {
  const src = dayOf(d), r = structuredClone(src || M.newDay(d)), eps = epsOf(d); let touched = false, bgAsk = r.bg > 0;
  let closer; const finish = async close => { close(true); await save(r); toast('Giornata salvata', () => src ? save(src) : remove(r)); };
  dialog('sheet', d === today() ? 'Chiudi la giornata' : itDate(d, {weekday: 'long', day: 'numeric', month: 'long'}), (body, close) => {
    closer = close;
    const set = (k, v) => { touched = true; r[k] = v; draw(); };
    let more = !!(r.sleep || r.mood || r.note);
    function draw() {
      const f = document.activeElement?.id;
      fill(body,
        eps.length ? h('p', {class: 'lead'}, `${M.scosse(eps.reduce((s, e) => s + e.n, 0))} in ${M.plural(eps.length, 'episodio', 'episodi')}.`)
          : h('label', {class: 'tick strong'}, h('input', {id: 'd-none', type: 'checkbox', checked: r.none, onchange: ev => set('none', ev.target.checked)}), 'Nessuna scossa in tutto il giorno'),
        field('imp', 'Quanto il dolore ha disturbato la giornata?', '0 per niente, 10 non sono riuscita a fare nulla', scale('imp', r.impact, 0, 10, v => set('impact', v))),
        h('section', {class: 'field'}, h('h3', {}, 'Come sono andati i pasti?'), M.MEALS.map(([k, n]) => {
          const auto = eps.some(e => e.act === n);
          return h('div', {class: 'meal'}, h('span', {id: 'ml' + k + '-l'}, n), auto ? h('em', {}, 'con scosse, già nel diario') : h('div', {class: 'seg', role: 'group', 'aria-labelledby': 'ml' + k + '-l'},
            [['ok', 'Tranquillo'], ['sc', 'Con scosse'], ['no', 'Saltato o cambiato']].map(([v, l]) => btn(l, () => set('meals', {...r.meals, [k]: r.meals[k] === v ? '' : v}), '', {id: `ml${k}-${v}`, 'aria-pressed': String(r.meals[k] === v)}))));
        }), h('p', {class: 'hint'}, '“Saltato o cambiato” per paura delle scosse, per esempio solo cibi morbidi.')),
        field('bgq', 'Dolore di fondo tra una scossa e l’altra?', '', h('div', {class: 'seg'}, btn('No', () => { bgAsk = false; r.bgDur = ''; set('bg', r.bg === 0 ? null : 0); }, '', {id: 'bg-no', 'aria-pressed': String(r.bg === 0)}), btn('Sì', () => { bgAsk = true; if (r.bg === 0) r.bg = null; touched = true; draw(); }, '', {id: 'bg-si', 'aria-pressed': String(bgAsk)})),
          bgAsk && [h('h4', {id: 'bg-l'}, 'Quanto era forte'), scale('bg', r.bg, 1, 10, v => set('bg', v)), h('h4', {id: 'bgd-l'}, 'Quanto è durato'), chips('bgd', M.BGDURS, [r.bgDur], t => set('bgDur', r.bgDur === t ? '' : t))]),
        h('details', {class: 'more', open: more, ontoggle: ev => { more = ev.target.open; }}, h('summary', {}, 'Sonno, umore, nota'),
          field('sl', 'Come hai dormito?', '', chips('sl', ['Bene', 'Così così', 'Male'], [r.sleep], t => set('sleep', r.sleep === t ? '' : t))),
          field('mo', 'Umore', '', chips('mo', ['Buono', 'Così così', 'Giù'], [r.mood], t => set('mood', r.mood === t ? '' : t))),
          h('label', {class: 'full'}, 'Nota', h('textarea', {id: 'd-note', rows: 3, maxlength: 1500, oninput: ev => { touched = true; r.note = ev.target.value; }}, r.note))),
        h('footer', {}, btn('Salva la giornata', () => finish(close), 'main wide', {id: 'd-save'})));
      if (f) document.getElementById(f)?.focus({preventScroll: true});
    }
    draw();
  }, async () => {
    if (!touched) return true;
    const a = await ask('Salvare la giornata?', 'Hai già segnato qualcosa.', [['Salva', 'si', 'main'], ['Non salvare', 'no', 'quiet']]);
    if (a === 'si') { finish(closer); return false; }
    return a === 'no';
  });
}

/* ---------- Oggi ---------- */
async function shock(strong) {
  const t = now(), rec = M.quick(list('ep'), t, strong), old = S.recs.get(rec.id)?.rec;
  navigator.vibrate?.(strong ? [40, 60, 40] : 40);
  await save(rec);
  toast(`${strong ? 'Scossa molto forte' : 'Scossa'} segnata alle ${M.hm(t)}`, () => old ? save(old) : remove(rec));
}
const watchers = new Set();
function drawn(el, fn) { const ro = new ResizeObserver(() => { const w = el.clientWidth; if (w && w !== el._w) { el._w = w; fn(w); } }); ro.observe(el); watchers.add(ro); return el; }

// Traccia del giorno: una punta per episodio, alta quanto l'intensità massima.
function trace(d) {
  const eps = epsOf(d), box = h('div', {class: 'trace', role: 'img', 'aria-label': eps.length ? 'Traccia del giorno: ' + eps.map(e => `ore ${e.h}, ${epCount(e)}, intensità ${e.max ?? 'da indicare'}`).join('; ') : 'Traccia del giorno, ancora nessuna scossa'});
  const X = (t, w) => 10 + (w - 20) * (+t.slice(0, 2) * 60 + +t.slice(3)) / 1440;
  return drawn(box, w => {
    const H = 104, base = 82, top = 16, live = d === today(), nx = live ? X(M.hm(now()), w) : w - 10, svg = h('svg:svg', {width: w, height: H, 'aria-hidden': 'true'});
    const Y = m => base - (base - top) * m / 10;
    svg.append(h('svg:line', {x1: 10, x2: w - 10, y1: base, y2: base, class: 'tl off'}), h('svg:line', {x1: 10, x2: nx, y1: base, y2: base, class: 'tl'}));
    [0, 6, 12, 18, 24].forEach(k => svg.append(h('svg:text', {x: 10 + (w - 20) * k / 24, y: H - 4, 'text-anchor': k ? k === 24 ? 'end' : 'middle' : 'start'}, k)));
    let lastX = -99;
    for (const e of eps) {
      const x = X(e.h, w), y = Y(e.max ?? 4);
      svg.append(h('svg:path', {d: `M${x - 6} ${base}L${x - 1} ${y}L${x + 2} ${base + 7}L${x + 6} ${base}`, class: 'spike' + (e.max == null ? ' unk' : '') + (e.f ? ' hot' : '')}));
      if (x - lastX > 20) { svg.append(h('svg:text', {x, y: y - 5, 'text-anchor': 'middle', class: 'cnt'}, e.n)); lastX = x; }
    }
    if (live) svg.append(h('svg:circle', {cx: nx, cy: base, r: 4, class: 'now'}));
    box.replaceChildren(svg);
  });
}
const bigDate = d => { const s = itDate(d, {weekday: 'long', day: 'numeric', month: 'long'}); return s[0].toUpperCase() + s.slice(1); };

function pageOggi() {
  const d = today(), eps = epsOf(d), n = eps.reduce((s, e) => s + e.n, 0), f = eps.reduce((s, e) => s + e.f, 0), mx = eps.map(e => e.max).filter(x => x != null), r = dayOf(d);
  const todo = list('ep').filter(e => !M.isDone(e) && e.d < d && e.d >= M.addDays(d, -7)).sort((a, b) => (b.d + b.h).localeCompare(a.d + a.h)), y = M.addDays(d, -1), first = firstDay();
  const cur = mine() && eps.find(e => e.open && e.last && Date.now() - e.last <= M.GROUP_MS);
  return [h('header', {class: 'band'}, h('div', {class: 'wrap'},
    h('div', {class: 'top'}, h('h1', {}, bigDate(d)), h('p', {id: 'status'}, statusText())),
    h('p', {class: 'big'}, h('b', {}, M.num(n)), h('span', {}, n === 1 ? 'scossa oggi' : 'scosse oggi', h('br'), n ? `${forti(f)}, intensità massima ${mx.length ? Math.max(...mx) : 'da indicare'}` : r?.none ? 'giornata tranquilla, già segnata' : 'finora nessuna segnata')),
    trace(d),
    mine() && h('div', {class: 'shock'}, btn([icon('bolt'), 'Scossa adesso'], () => shock(false), 'now', {id: 'sh'}), btn('Molto forte adesso', () => shock(true), 'hot', {id: 'shf'})))),
  h('main', {class: 'wrap'},
    cur && h('section', {class: 'cur'}, h('div', {class: 'grow'}, h('strong', {}, `Dalle ${cur.h}: ${M.scosse(cur.n)}${cur.f ? ', ' + forti(cur.f) : ''}`), h('p', {}, 'Le scosse segnate entro 10 minuti l’una dall’altra finiscono qui.')), btn('Aggiungi i dettagli', () => editEp(cur), 'main')),
    todo.length > 0 && mine() && h('section', {}, h('h2', {}, 'Da completare'), h('ul', {class: 'eps'}, todo.slice(0, 5).map(e => { const li = epRow(e); li.querySelector('time').prepend(h('small', {}, itDate(e.d, {day: 'numeric', month: 'short'}))); return li; }))),
    h('section', {}, h('div', {class: 'hrow'}, h('h2', {}, 'Episodi di oggi'), mine() && btn([icon('plus'), 'Aggiungi'], () => editEp(M.newEp(now()), true), 'quiet', {id: 'add'})),
      eps.length ? h('ul', {class: 'eps'}, [...eps].reverse().map(epRow)) : h('p', {class: 'empty'}, mine() ? 'Quando arriva una scossa tocca il pulsante grande: si salva l’ora, i dettagli li aggiungi quando te la senti.' : S.recs.size ? 'Oggi non è ancora stato segnato nulla.' : 'Il diario è ancora vuoto. Se sono già state scritte delle voci, controlla che il link ricevuto sia completo.')),
    mine() ? h('section', {class: 'close'}, h('div', {class: 'grow'}, h('h2', {}, r ? 'Giornata chiusa' : 'Fine giornata'), r ? daySummary(d) : h('p', {}, 'Un minuto la sera: quanto ha disturbato, i pasti, il dolore di fondo.')), btn(r ? 'Modifica' : 'Chiudi la giornata', () => editDay(d), r ? 'quiet' : 'main', {id: 'close'}),
      !r && !dayOf(y) && first && first <= y && btn('Chiudi quella di ieri', () => editDay(y), 'quiet')) : r && h('section', {}, h('h2', {}, 'Fine giornata'), daySummary(d)))];
}
const firstDay = () => every().filter(r => r.t === 'ep' || r.t === 'day').map(r => r.d).sort()[0];

/* ---------- Calendario ---------- */
function pageCal() {
  const d0 = today(); S.month ||= d0.slice(0, 7); S.day ||= d0;
  const a = S.month + '-01', t = M.toDate(a), last = M.ymd(new Date(t.getFullYear(), t.getMonth() + 1, 0, 12)), st = M.stats(every(), a, last), lead = (t.getDay() + 6) % 7;
  const move = k => { const m = M.ymd(new Date(t.getFullYear(), t.getMonth() + k, 1, 12)); S.month = m.slice(0, 7); S.day = m.slice(0, 7) === d0.slice(0, 7) ? d0 : m; render(); };
  const eps = epsOf(S.day), sum = daySummary(S.day), title = itDate(a, {month: 'long', year: 'numeric'});
  return [h('header', {class: 'band slim'}, h('div', {class: 'wrap hrow'}, btn(icon('prev'), () => move(-1), 'round', {'aria-label': 'Mese precedente', id: 'm-'}), h('h1', {}, title[0].toUpperCase() + title.slice(1)), btn(icon('next'), () => move(1), 'round', {'aria-label': 'Mese successivo', id: 'm+', disabled: S.month >= d0.slice(0, 7)}))),
    h('main', {class: 'wrap'},
      h('div', {class: 'cal'}, ['L', 'M', 'M', 'G', 'V', 'S', 'D'].map(x => h('span', {class: 'wd', 'aria-hidden': 'true'}, x)), Array.from({length: lead}, () => h('span')),
        st.days.map(x => btn([h('i', {}, +x.d.slice(8)), h('b', {}, x.filled ? M.num(x.n) : '')], () => { S.day = x.d; render(); }, `day b${x.filled ? M.band(x.max) : 0}${x.filled ? ' fill' : ''}${x.d === d0 ? ' today' : ''}`,
          {id: 'c' + x.d, disabled: x.d > d0, 'aria-pressed': String(x.d === S.day), 'aria-label': `${itDate(x.d, {day: 'numeric', month: 'long'})}: ${x.filled ? M.scosse(x.n) + (x.max ? ', intensità massima ' + x.max : '') : 'non compilato'}`}))),
      h('div', {class: 'key'}, h('span', {}, 'Intensità massima'), [['1–3', 1], ['4–6', 2], ['7–8', 3], ['9–10', 4]].map(([l, k]) => h('span', {}, h('i', {class: 'sw b' + k}), l)), h('span', {}, 'Il numero grande conta le scosse.')),
      h('section', {}, h('div', {class: 'hrow'}, h('h2', {}, bigDate(S.day)), mine() && btn([icon('plus'), 'Aggiungi'], () => editEp({...M.newEp(now()), d: S.day}, true), 'quiet')),
        eps.length ? h('ul', {class: 'eps'}, eps.map(epRow)) : !sum && h('p', {class: 'empty'}, 'Giorno non compilato: non entra nelle medie.'), sum, mine() && btn(dayOf(S.day) ? 'Modifica la giornata' : 'Chiudi questa giornata', () => editDay(S.day), 'quiet wide')))];
}

/* ---------- Andamento ---------- */
function showTip(x, y, rows) {
  tip.replaceChildren(...rows.map(([v, l, c]) => h('div', {}, c && h('i', {class: c}), h('b', {}, v), ' ', l)));
  tip.className = 'on'; const r = tip.getBoundingClientRect();
  tip.style.left = Math.max(8, Math.min(innerWidth - r.width - 8, x - r.width / 2)) + 'px'; tip.style.top = Math.max(8, y - r.height - 12) + 'px';
}
const hideTip = () => { tip.className = ''; };
addEventListener('scroll', hideTip, {passive: true}); addEventListener('pointerdown', e => { if (!e.target.closest?.('.cols')) hideTip(); });

function columns(data, o) {
  const box = h('div', {class: 'cols', tabindex: 0, role: 'img', 'aria-label': o.label}); let at = -1, hit = [];
  const show = i => { if (i < 0 || i >= data.length) return; at = i; const b = box.getBoundingClientRect(), p = hit[i]; box.querySelectorAll('.cg').forEach((g, j) => g.classList.toggle('on', j === i)); showTip(b.left + p[0], b.top + p[1], o.tip(data[i], i)); };
  box.addEventListener('keydown', e => { const k = {ArrowRight: 1, ArrowLeft: -1}[e.key]; if (k) { e.preventDefault(); show(Math.max(0, Math.min(data.length - 1, at + k))); } });
  box.addEventListener('blur', hideTip);
  const pt = e => { const x = e.clientX - box.getBoundingClientRect().left; let best = 0; hit.forEach((p, i) => { if (Math.abs(p[0] - x) < Math.abs(hit[best][0] - x)) best = i; }); show(best); };
  box.addEventListener('pointermove', pt); box.addEventListener('pointerdown', pt); box.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') { hideTip(); box.querySelectorAll('.cg.on').forEach(g => g.classList.remove('on')); } });
  return drawn(box, w => {
    const L = 30, H = o.h, top = 10, base = H - 20 - (o.strip ? 12 : 0), max = M.niceMax(Math.max(1, ...data.map(b => b.n))), bw = (w - L) / data.length, cw = Math.max(1.5, Math.min(24, bw - Math.min(2, bw * .3))), Y = v => base - (base - top) * v / max;
    const svg = h('svg:svg', {width: w, height: H, 'aria-hidden': 'true'}); hit = [];
    for (const v of [0, max / 2, max]) svg.append(h('svg:line', {x1: L, x2: w, y1: Y(v), y2: Y(v), class: 'grid'}), h('svg:text', {x: L - 6, y: Y(v) + 4, 'text-anchor': 'end'}, M.num(v)));
    const cap = (x, y, ww, hh, r) => { r = Math.min(r, ww / 2, hh); return `M${x} ${y + hh}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + ww - r}Q${x + ww} ${y} ${x + ww} ${y + r}V${y + hh}Z`; };
    const step = Math.max(1, Math.ceil(data.length * 40 / (w - L)));
    data.forEach((b, i) => {
      const x = L + i * bw + (bw - cw) / 2, g = h('svg:g', {class: 'cg'}), rest = b.n - b.f, yf = Y(b.f), yn = Y(b.n);
      if (b.f > 0) g.append(h('svg:path', {d: cap(x, yf, cw, base - yf, rest > 0 ? 0 : 4), class: 'c2'}));
      if (rest > 0) { const gap = b.f > 0 ? Math.min(2, (yf - yn) / 2) : 0; g.append(h('svg:path', {d: cap(x, yn, cw, yf - yn - gap, 4), class: 'c1'})); }
      if (o.strip && b.max != null) g.append(h('svg:rect', {x, y: base + 5, width: cw, height: 7, rx: 1.5, class: 'st b' + M.band(b.max)}));
      if (o.x && i % (o.every || step) === 0) g.append(h('svg:text', {x: x + cw / 2, y: H - 3, 'text-anchor': 'middle'}, o.x(b, i)));
      if (o.mark?.(b)) g.append(h('svg:line', {x1: x + cw / 2, x2: x + cw / 2, y1: 0, y2: base, class: 'mark'}));
      svg.append(g); hit.push([x + cw / 2, yn]);
    });
    box.replaceChildren(svg);
  });
}
const legend = () => h('div', {class: 'key'}, h('span', {}, h('i', {class: 'sw c1'}), 'Altre scosse'), h('span', {}, h('i', {class: 'sw c2'}), 'Molto forti'));
const table = (head, rows, sum) => h('details', {class: 'more'}, h('summary', {}, sum || 'Vedi i numeri'), h('div', {class: 'scroll'}, h('table', {}, h('thead', {}, h('tr', {}, head.map(x => h('th', {scope: 'col'}, x)))), h('tbody', {}, rows.map(r => h('tr', {}, r.map(c => h('td', {}, c))))))));
function bars(title, hint, gs, none) {
  const max = Math.max(1, ...gs.map(g => g.n));
  return h('section', {class: 'chart'}, h('h2', {}, title), hint && h('p', {class: 'hint'}, hint), gs.length ? [legend(), h('ul', {class: 'bars'}, gs.slice(0, 8).map(g => h('li', {}, h('div', {class: 'hrow'}, h('strong', {}, g.k), h('span', {}, M.scosse(g.n))),
    h('div', {class: 'bar', style: {width: Math.max(2, g.n / max * 100) + '%'}}, g.f > 0 && h('i', {class: 'c2', style: {'flex-grow': g.f}}), g.n > g.f && h('i', {class: 'c1', style: {'flex-grow': g.n - g.f}})),
    h('small', {}, `${M.plural(g.eps, 'episodio', 'episodi')}, ${forti(g.f)}, intensità massima ${g.max ?? 'non indicata'}`)))), gs.length > 8 && table(['Voce', 'Episodi', 'Scosse', 'Molto forti', 'Massima'], gs.map(g => [g.k, g.eps, g.n, g.f, g.max ?? '–']), `Vedi tutte e ${gs.length}`)] : h('p', {class: 'empty'}, none));
}
function span() {
  const t = today(), first = firstDay() || t; let a, b = t;
  if (S.period === 'x') { a = S.from || first; b = S.to || t; if (a > b) [a, b] = [b, a]; } else { a = S.period === 'tutto' ? first : M.addDays(t, 1 - S.period); if (a < first) a = first; }
  return [a, b];
}
function pageGraf() {
  const [a, b] = span(), st = M.stats(every(), a, b), bk = M.buckets(st), len = st.days.length, pv = M.stats(every(), M.addDays(a, -len), M.addDays(a, -1));
  const cmp = S.period !== 'tutto' && pv.filled >= 3 && st.filled ? h('p', {class: 'cmp'}, `Nei ${len} giorni precedenti erano ${M.num(pv.perDay)} al giorno, ${M.num(pv.strongDay)} molto forti.`) : null;
  const per = [['7', '7 giorni'], ['30', '30 giorni'], ['90', '90 giorni'], ['tutto', 'Tutto'], ['x', 'Date']], fmt = d => itDate(d, {day: 'numeric', month: 'short'});
  const when = x => bk.weekly ? `${fmt(x.from)} – ${fmt(x.to)}` : itDate(x.from, {weekday: 'short', day: 'numeric', month: 'short'});
  const mt = st.meals.filter(m => m.tot);
  return [h('header', {class: 'band slim'}, h('div', {class: 'wrap'}, h('h1', {}, st.filled ? `In media ${M.num(st.perDay)} scosse al giorno, ${M.num(st.strongDay)} molto forti` : 'Ancora nessun giorno compilato'), h('p', {id: 'status', class: 'sub'}, `Dal ${itDate(a, {day: 'numeric', month: 'long'})} al ${itDate(b, {day: 'numeric', month: 'long'})}, ${st.filled} giorni compilati su ${len}`), cmp)),
    h('main', {class: 'wrap'},
      h('div', {class: 'filters'}, h('div', {class: 'seg', role: 'group', 'aria-label': 'Periodo'}, per.map(([k, l]) => btn(l, () => { S.period = k; if (k === 'x') { S.from ||= a; S.to ||= b; } render(); }, '', {id: 'pr' + k, 'aria-pressed': String(S.period === k)}))),
        S.period === 'x' && h('div', {class: 'two'}, h('label', {}, 'Dal', h('input', {type: 'date', id: 'fr', value: a, max: today(), onchange: e => { if (e.target.value) { S.from = e.target.value; render(); } }})), h('label', {}, 'Al', h('input', {type: 'date', id: 'to', value: b, max: today(), onchange: e => { if (e.target.value) { S.to = e.target.value; render(); } }})))),
      !st.filled ? h('p', {class: 'empty'}, 'I grafici compaiono appena c’è almeno un giorno con un episodio o segnato senza scosse.') : [
        h('dl', {class: 'tiles'}, [['Intensità massima', st.max ?? '–', 'da 1 a 10'], ['Giorni senza scosse', st.zero, `su ${st.filled} compilati`], ['Scosse in tutto', M.num(st.total), forti(st.strong)], ['Disturbo sulla giornata', st.impact == null ? '–' : M.num(st.impact), st.impactN ? `media su ${st.impactN} giorni, da 0 a 10` : 'non ancora segnato']].map(([l, v, s]) => h('div', {}, h('dt', {}, l), h('dd', {}, v), h('small', {}, s)))),
        h('section', {class: 'chart'}, h('h2', {}, bk.weekly ? 'Scosse al giorno, media settimanale' : 'Scosse per giorno'), legend(),
          columns(bk.list, {h: 210, strip: true, label: `Scosse per ${bk.weekly ? 'settimana' : 'giorno'}, massimo ${M.num(Math.max(...bk.list.map(x => x.n)))}. I valori sono nella tabella sotto.`, x: x => { const [, m, g] = x.from.split('-'); return `${+g}/${+m}`; }, mark: x => st.evs.some(e => e.d >= x.from && e.d <= x.to),
            tip: x => [[when(x), ''], ...(x.filled ? [[M.num(x.n), bk.weekly ? 'scosse al giorno' : x.n === 1 ? 'scossa' : 'scosse'], [M.num(x.f), 'molto forti', 'c2'], [x.max ?? '–', 'intensità massima']] : [['', 'non compilato']]), ...st.evs.filter(e => e.d >= x.from && e.d <= x.to).map(e => [e.kind, e.note])]}),
          h('div', {class: 'key'}, h('span', {}, 'Striscia: intensità massima'), [['1–3', 1], ['4–6', 2], ['7–8', 3], ['9–10', 4]].map(([l, k]) => h('span', {}, h('i', {class: 'sw b' + k}), l)), st.evs.length > 0 && h('span', {}, 'Linea tratteggiata: visita o evento')),
          table([bk.weekly ? 'Settimana' : 'Giorno', 'Scosse', 'Molto forti', 'Massima'], bk.list.map(x => [when(x), x.filled ? M.num(x.n) : 'non compilato', x.filled ? M.num(x.f) : '', x.max ?? '–']))),
        h('section', {class: 'chart'}, h('h2', {}, (() => { const s = [...st.slots].sort((p, q) => q.n - p.n)[0]; return s.n ? `Orari: soprattutto ${{Notte: 'di notte', Mattina: 'di mattina', Pomeriggio: 'nel pomeriggio', Sera: 'di sera'}[s.name]}` : 'Orari'; })()), h('p', {class: 'hint'}, 'Scosse per ora di inizio dell’episodio'), legend(),
          columns(st.hours, {h: 150, every: 3, label: 'Scosse per ora del giorno', x: (x, i) => i, tip: (x, i) => [[`${i}:00 – ${i + 1}:00`, ''], [M.num(x.n), x.n === 1 ? 'scossa' : 'scosse'], [M.num(x.f), 'molto forti', 'c2']]}),
          table(['Fascia', 'Scosse', 'Molto forti'], st.slots.map(s => [`${s.name}, ${s.a}–${s.b}`, M.num(s.n), M.num(s.f)]))),
        bars('Fattori scatenanti', 'Se un episodio ha più fattori, le sue scosse contano per ognuno.', st.trigs, 'Nessun fattore ancora indicato.'),
        bars('Durante che cosa', '', st.acts, 'Nessuna attività ancora indicata.'),
        mt.length > 0 && h('section', {class: 'chart'}, h('h2', {}, 'Pasti'), h('div', {class: 'key'}, h('span', {}, h('i', {class: 'sw c2'}), 'Con scosse'), h('span', {}, h('i', {class: 'sw c1'}), 'Saltato o cambiato'), h('span', {}, h('i', {class: 'sw c0'}), 'Tranquillo')),
          h('ul', {class: 'bars'}, mt.map(m => h('li', {}, h('div', {class: 'hrow'}, h('strong', {}, m.name), h('span', {}, `con scosse ${m.sc} su ${m.tot}`)), h('div', {class: 'bar'}, [['c2', m.sc], ['c1', m.no], ['c0', m.ok]].filter(x => x[1]).map(([c, v]) => h('i', {class: c, style: {'flex-grow': v}}))), h('small', {}, `${m.no} saltati o cambiati, ${m.ok} tranquilli`))))),
        st.bgAsked > 0 && h('section', {class: 'chart'}, h('h2', {}, 'Dolore di fondo'), h('p', {}, st.bgDays ? `Presente in ${st.bgDays} giorni su ${st.bgAsked} registrati, intensità media ${M.num(st.bgMean)} su 10.` : `Assente nei ${st.bgAsked} giorni registrati.`)),
        h('section', {class: 'export'}, h('h2', {}, 'Per il neurologo'), h('p', {}, 'Il PDF riassume il periodo scelto qui sopra. Non contiene nomi: c’è una riga da compilare a mano.'),
          h('label', {class: 'tick'}, h('input', {type: 'checkbox', id: 'nt', checked: S.notes, onchange: e => { S.notes = e.target.checked; }}), 'Includi le note scritte a mano'),
          btn('Crea il PDF', ev => makePdf(ev.currentTarget, st), 'main wide', {id: 'pdf'}),
          h('div', {class: 'two'}, btn('Episodi per Excel', () => give(`scosse-episodi-${a}_${b}.csv`, new Blob([M.csvEps(st)], {type: 'text/csv'})), 'quiet'), btn('Giornate per Excel', () => give(`scosse-giornate-${a}_${b}.csv`, new Blob([M.csvDays(st)], {type: 'text/csv'})), 'quiet')))])];
}

/* ---------- file ---------- */
async function makePdf(b, st) {
  b.disabled = true; b.textContent = 'Preparo il PDF';
  try { await give(`diario-scosse-${st.from}_${st.to}.pdf`, await pdf(st, {notes: S.notes})); } catch (e) { console.warn(e); toast('Non sono riuscito a creare il PDF. Riprova.'); }
  b.disabled = false; b.textContent = 'Crea il PDF';
}
async function download(name, blob) {
  if (DEMO) { try { const d = await window.claude?.use('downloads'); if (d) return void await d.save({filename: name, data: blob}); } catch { return; } return toast('In questa anteprima il file non si può salvare.'); }
  const u = URL.createObjectURL(blob), a = h('a', {href: u, download: name}); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60e3);
}
async function give(name, blob) {
  const file = new File([blob], name, {type: blob.type || (name.endsWith('.pdf') ? 'application/pdf' : 'text/csv')});
  let can = false; try { can = !DEMO && !!navigator.canShare?.({files: [file]}); } catch {}
  if (!can) { await download(name, blob); if (!DEMO) toast('File salvato tra i download'); return; }
  const r = await ask('Il file è pronto', name, [['Invia o condividi', 'share', 'main'], ['Salva sul telefono', 'save', 'quiet']]);
  if (r === 'save') { await download(name, blob); toast('File salvato tra i download'); }
  if (r === 'share') try { await navigator.share({files: [file]}); } catch (e) { if (e.name !== 'AbortError') { await download(name, blob); toast('Condivisione non riuscita: file salvato tra i download'); } }
}

/* ---------- Altro ---------- */
const link = role => location.origin + location.pathname.replace(/index\.html$/, '') + `#${role}=${S.secret}`;
async function send(url, title) {
  if (navigator.share && !DEMO) try { await navigator.share({title, url}); return; } catch (e) { if (e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(url); toast('Link copiato'); } catch { ask(title, url, [['Chiudi', 1, 'main']]); }
}
function editEv(src) {
  const e = structuredClone(src || {id: M.uid(), t: 'ev', d: today(), kind: 'Visita', note: ''});
  dialog('sheet', 'Visita o evento', (body, close) => {
    const draw = () => fill(body, h('label', {class: 'full'}, 'Giorno', h('input', {type: 'date', id: 'v-d', value: e.d, onchange: x => { e.d = x.target.value || e.d; }})), field('vk', 'Tipo', '', chips('vk', M.EVKINDS, [e.kind], t => { e.kind = t; draw(); })), h('label', {class: 'full'}, 'Nota', h('textarea', {id: 'v-n', rows: 3, maxlength: 1500, oninput: x => { e.note = x.target.value; }}, e.note)),
      src && btn('Elimina', () => { close(1); remove(src); toast('Evento eliminato', () => save(src)); }, 'quiet wide danger'), h('footer', {}, btn('Salva', () => { close(1); save(e); toast('Evento salvato'); }, 'main wide')));
    draw();
  });
}
async function restore(file) {
  try {
    const j = JSON.parse(await file.text()); if (j.app !== 'diario-scosse' || !Array.isArray(j.voci)) throw 0;
    const ok = j.voci.filter(r => r && typeof r.id === 'string' && /^[\w-]{1,40}$/.test(r.id) && ['ep', 'day', 'ev', 'cfg'].includes(r.t) && (r.t === 'cfg' || /^\d{4}-\d\d-\d\d$/.test(r.d)) && M.newer(S.recs.get(r.id)?.rec, r));
    await save(...ok.map(r => r.t === 'ep' ? M.fixEp({...M.newEp(now()), ...r, trig: Array.isArray(r.trig) ? r.trig.map(String) : []}) : r)); toast(ok.length ? `Recuperate ${M.plural(ok.length, 'voce', 'voci')}` : 'Era già tutto presente');
  } catch { toast('Questo file non è una copia del diario.'); }
}
async function wipeAll() {
  const v = await ask('Cancellare tutto il diario?', 'Le voci spariscono da questo telefono, dall’archivio online e da chi le sta leggendo, appena riapre l’app. Non si può tornare indietro.', [['Annulla', null, 'main'], ['Cancella tutto', 'ok', 'quiet danger']]);
  if (v !== 'ok') return;
  if (Net.online()) try {
    S.k ||= await Net.keys(S.secret); const {recs} = await Net.pull(S.k, '');
    const at = Date.now() + 1; await Net.push(S.k, [{id: 'meta', t: 'wipe', at, up: at}]); await Net.wipe(S.k, [...new Set([...recs.map(r => r.id), ...S.recs.keys()])].filter(id => id !== 'meta'));
  } catch { return toast('Serve la rete per cancellare anche la copia online. Riprova quando c’è.'); }
  await DB.clear(); location.replace(location.pathname);
}
function pageAltro() {
  const evs = list('ev').sort((a, b) => b.d.localeCompare(a.d)), c = cfg(), net = Net.online() || DEMO, own = [...c.acts.map(x => ['acts', x]), ...c.trigs.map(x => ['trigs', x])];
  return [h('header', {class: 'band slim'}, h('div', {class: 'wrap'}, h('h1', {}, 'Condivisione e dati'), h('p', {id: 'status', class: 'sub'}, statusText()))), h('main', {class: 'wrap'},
    mine() ? h('section', {}, h('h2', {}, 'Chi può leggere il diario'), h('p', {}, net ? 'Chi riceve questo link vede tutto quello che scrivi, note comprese, ma non può modificarlo. Mandalo solo a chi vuoi tu.' : 'L’archivio online non è ancora collegato: per ora il diario resta solo su questo telefono.'), net && btn('Manda il link di lettura', () => send(link('vedi'), 'Diario delle scosse'), 'main wide', {id: 'sv'}))
      : h('section', {}, h('h2', {}, 'Stai leggendo un diario condiviso'), h('p', {}, 'Vedi le voci appena vengono inviate. Non puoi modificarle.'), !DEMO && btn('Aggiorna adesso', async () => { await sync(); toast(statusText()); }, 'quiet wide'), !DEMO && btn('Togli il diario da questo telefono', async () => { if (await ask('Togliere il diario da qui?', 'Le voci restano sul telefono di chi le scrive. Per rileggerle ti servirà di nuovo il link.', [['Togli', 1, 'main'], ['Annulla', null, 'quiet']])) { await DB.clear(); location.replace(location.pathname); } }, 'quiet wide danger')),
    h('section', {}, h('div', {class: 'hrow'}, h('h2', {}, 'Visite ed eventi'), mine() && btn([icon('plus'), 'Aggiungi'], () => editEv(), 'quiet')), evs.length ? h('ul', {class: 'eps'}, evs.map(e => h('li', {}, h(mine() ? 'button' : 'div', {class: 'ep', type: mine() && 'button', onclick: mine() && (() => editEv(e))}, h('time', {}, itDate(e.d, {day: 'numeric', month: 'short'})), h('div', {class: 'grow'}, h('strong', {}, e.kind), e.note && h('small', {}, e.note)))))) : h('p', {class: 'empty'}, 'Visite, esami o l’inizio di una cura compaiono come linea nei grafici e nel PDF.')),
    mine() && own.length > 0 && h('section', {}, h('h2', {}, 'Voci aggiunte da te'), h('p', {class: 'hint'}, 'Togliendole spariscono dall’elenco, non dagli episodi già scritti.'), h('div', {class: 'chips'}, own.map(([k, x]) => btn([x, icon('x')], () => save({...c, [k]: c[k].filter(y => y !== x)}), '', {'aria-label': 'Togli ' + x})))),
    mine() && h('section', {}, h('h2', {}, 'Copia di sicurezza'), h('p', {}, 'Un file con tutto il diario, leggibile da chiunque lo apra. Conservalo in un posto tuo.'),
      h('div', {class: 'two'}, btn('Salva una copia', () => give(`diario-scosse-copia-${today()}.json`, new Blob([JSON.stringify({app: 'diario-scosse', v: 1, voci: every()}, null, 1)], {type: 'application/json'})), 'quiet'), h('label', {class: 'filebtn'}, 'Recupera da file', h('input', {type: 'file', accept: '.json,application/json', onchange: e => { if (e.target.files[0]) restore(e.target.files[0]); e.target.value = ''; }}))),
      Net.online() && btn('Scrivi anche da un altro tuo telefono', async () => { if (await ask('Link per scrivere', 'Chi apre questo link può aggiungere e modificare le voci. Usalo solo per un telefono tuo, per esempio quando lo cambi.', [['Manda il link', 1, 'main'], ['Annulla', null, 'quiet']])) send(link('scrivi'), 'Diario delle scosse, link per scrivere'); }, 'quiet wide')),
    h('section', {}, h('h2', {}, 'Come funziona'), h('p', {}, 'Le voci si salvano prima sul telefono, anche senza rete. Quando c’è rete partono cifrate verso l’archivio online: solo chi ha il link può leggerle.'), h('p', {}, 'È un diario personale. Non fa diagnosi e non dà consigli di cura. I campi seguono quelli chiesti nei diari per la nevralgia del trigemino studiati con i pazienti, ma questo non è uno strumento clinico validato.')),
    mine() && !DEMO && h('section', {}, btn('Cancella tutto il diario', wipeAll, 'quiet wide danger')))];
}

/* ---------- prima apertura ---------- */
function welcome() {
  const inp = h('input', {id: 'lk', autocomplete: 'off', placeholder: 'https://…', 'aria-label': 'Link ricevuto'});
  return h('div', {class: 'hello'}, h('div', {class: 'wrap'}, h('svg:svg', {viewBox: '0 0 360 120', class: 'wave', 'aria-hidden': 'true'}, h('svg:path', {d: 'M0 84H70L80 60 86 92 94 84H150L162 14 170 104 180 84H238L246 44 252 94 260 84H360'})),
    h('h1', {}, 'Diario delle scosse'), h('p', {}, 'Un tocco quando arriva la scossa. I dettagli li aggiungi dopo.'),
    btn('Inizia il mio diario', async () => { S.role = 'scrivi'; S.secret = Net.newSecret(); await persist(); navigator.storage?.persist?.(); render(); sync(); }, 'now', {id: 'start'}),
    h('p', {class: 'fine'}, 'Lo leggi solo tu, finché non decidi di mandare il link a qualcuno.'),
    h('details', {}, h('summary', {}, 'Ho ricevuto un link per leggere un diario'), h('p', {}, 'Tocca il link nel messaggio. Se hai aperto l’app dalla schermata Home, incollalo qui.'), h('form', {class: 'two', onsubmit: e => { e.preventDefault(); const m = /#(vedi|scrivi)=([\w-]{43})/.exec(inp.value); if (m) useLink(m[1], m[2]); else toast('Il link non è completo. Copialo di nuovo dal messaggio.'); }}, inp, h('button', {class: 'quiet'}, 'Apri')))));
}
const iosTab = () => /iP(hone|ad|od)/.test(navigator.userAgent) && !navigator.standalone;
async function useLink(role, secret) {
  if (S.secret === secret) { if (S.role === 'vedi' && role === 'scrivi') { S.role = role; await persist(); render(); toast('Ora puoi scrivere da questo telefono'); } else if (S.role !== role) toast('Da questo telefono scrivi già in questo diario'); }
  else {
    if (S.role === 'scrivi' && S.recs.size) {
      const merge = role === 'scrivi';
      if (!await ask(merge ? 'Unire i due diari?' : 'Aprire l’altro diario?', merge ? 'Le voci già scritte su questo telefono vengono aggiunte al diario del link.' : 'Su questo telefono c’è un diario tuo, che verrà tolto da qui. Se non hai una copia, annulla e salvala da Altro.', [[merge ? 'Unisci' : 'Apri l’altro', 1, 'main'], ['Annulla', null, 'quiet']])) return clean();
      if (merge) { S.recs.forEach(r => { r.dirty = true; }); await DB.put([...S.recs.values()]); }
    } else if (S.role && !await ask('Cambiare diario?', 'Questo telefono è collegato a un altro diario.', [['Cambia', 1, 'main'], ['Annulla', null, 'quiet']])) return clean();
    if (role === 'vedi' || S.role === 'vedi') { await DB.clear(); S.recs.clear(); }
    Object.assign(S, {role, secret, k: null, cursor: '', syncAt: 0}); await DB.set('wiped', 0); await persist(); navigator.storage?.persist?.(); render(); sync();
  }
  clean();
}
// Su iPhone il link resta nell'indirizzo finché si è nel browser: così "Aggiungi a Home" lo conserva.
function clean() { if (!location.hash) return; if (iosTab() && S.role === 'vedi') { $('#manifest')?.remove(); return; } history.replaceState(null, '', location.pathname); }
const fromHash = () => { const m = /^#(vedi|scrivi)=([\w-]{43})$/.exec(location.hash); if (m) return useLink(m[1], m[2]); };

/* ---------- disegno ---------- */
const PAGES = {oggi: [pageOggi, 'Oggi'], cal: [pageCal, 'Calendario'], graf: [pageGraf, 'Andamento'], altro: [pageAltro, 'Altro']};
let shown = '';
function render() {
  const f = document.activeElement?.closest?.('#app') ? document.activeElement.id : '', y = scrollY; hideTip();
  watchers.forEach(r => r.disconnect()); watchers.clear();
  if (!S.role) { app.replaceChildren(welcome()); return; }
  const open = [...app.querySelectorAll('details[open]')].map(d => d.querySelector('summary').textContent);
  app.replaceChildren(...(DEMO ? [h('div', {class: 'demo'}, h('span', {}, 'Dati inventati'), h('div', {class: 'seg'}, btn('Come la vede lei', () => { S.role = 'scrivi'; render(); }, '', {'aria-pressed': String(mine())}), btn('Come la vedi tu', () => { S.role = 'vedi'; render(); }, '', {'aria-pressed': String(!mine())})))] : []),
    ...PAGES[S.tab][0]().filter(Boolean), h('nav', {'aria-label': 'Sezioni'}, Object.entries(PAGES).map(([k, [, l]]) => btn([icon(k), l], () => { S.tab = k; if (k === 'cal') { S.day = today(); S.month = S.day.slice(0, 7); } render(); }, '', {id: 'nav-' + k, 'aria-current': S.tab === k ? 'page' : null}))));
  if (shown === S.tab) app.querySelectorAll('main details').forEach(d => { if (open.includes(d.querySelector('summary').textContent)) d.open = true; });
  scrollTo(0, shown === S.tab ? y : 0); shown = S.tab;
  if (f) document.getElementById(f)?.focus({preventScroll: true});
}

export async function start(seed) {
  S.stored = await DB.init(DEMO);
  if (seed) { S.role = 'scrivi'; S.secret = Net.newSecret(); seed.forEach(rec => S.recs.set(rec.id, {id: rec.id, rec, dirty: false})); S.stored = true; }
  else { S.role = await DB.get('role') || null; S.secret = await DB.get('secret') || null; S.cursor = await DB.get('cursor') || ''; S.syncAt = await DB.get('syncAt') || 0; (await DB.all()).forEach(r => S.recs.set(r.id, r)); }
  render(); await fromHash(); sync();
  let day = today();
  const wake = async () => { if (document.visibilityState !== 'visible') return; if (!DEMO && S.role) for (const r of await DB.all()) if (M.newer(S.recs.get(r.id)?.rec, r.rec)) S.recs.set(r.id, r); if (!document.querySelector('dialog[open]')) render(); sync(); };
  document.addEventListener('visibilitychange', wake); addEventListener('online', sync); addEventListener('hashchange', fromHash);
  setInterval(() => { if (document.visibilityState !== 'visible') return; if (day !== today() || S.tab === 'oggi') { day = today(); if (!document.querySelector('dialog[open]') && !document.activeElement?.matches?.('input,textarea')) render(); } sync(); }, 60e3);
  if (!DEMO && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(e => console.warn('sw', e.message));
}
if (!DEMO) start();
