// Logica pura: nessun accesso a schermo, rete o memoria. Provata da test/model.test.mjs.

export const MEALS = [['c', 'Colazione'], ['p', 'Pranzo'], ['s', 'Cena']];
export const ACTS = ['Colazione', 'Pranzo', 'Cena', 'Spuntino', 'Lavarsi i denti', 'Lavarsi o doccia', 'Conversazione', 'Telefonata', 'Lavoro', 'Faccende di casa', 'Fuori casa', 'Riposo', 'Sonno'];
export const TRIGS = ['Mimica facciale', 'Masticare', 'Parlare', 'Toccare il viso', 'Spazzolino', 'Lavare il viso', 'Aria o vento freddo', 'Bevanda calda', 'Bevanda fredda', 'Trucco o crema', 'Telefono o cuscino sul viso'];
export const SPONT = 'Nessuno, spontanea';
export const DURS = ['Un istante', 'Pochi secondi', 'Fino a 2 minuti', 'Oltre 2 minuti'];
export const BGDURS = ['Meno di un’ora', 'Alcune ore', 'Quasi tutto il giorno'];
export const EVKINDS = ['Visita', 'Esame', 'Inizio o cambio di cura', 'Altro'];
export const SLOTS = [['Notte', 0, 6], ['Mattina', 6, 12], ['Pomeriggio', 12, 18], ['Sera', 18, 24]];
export const GROUP_MS = 10 * 60e3;   // tocchi ravvicinati = stesso episodio

const p2 = n => String(n).padStart(2, '0');
export const ymd = t => `${t.getFullYear()}-${p2(t.getMonth() + 1)}-${p2(t.getDate())}`;
export const hm = t => `${p2(t.getHours())}:${p2(t.getMinutes())}`;
export const toDate = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
export const addDays = (s, k) => { const t = toDate(s); t.setDate(t.getDate() + k); return ymd(t); };
export const daysBetween = (a, b) => Math.round((toDate(b) - toDate(a)) / 864e5);
export const range = (a, b) => { const r = []; for (let d = a; d <= b; d = addDays(d, 1)) r.push(d); return r; };

export const range1 = (a, b) => Array.from({length: b - a + 1}, (_, i) => a + i);

export const uid = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('');
export const newEp = (now, x = {}) => ({id: uid(), t: 'ep', d: ymd(now), h: hm(now), n: 1, approx: false, f: 0, max: null, min: null, act: '', trig: [], dur: '', eye: false, note: '', open: false, ...x});
export const newDay = d => ({id: 'day-' + d, t: 'day', d, none: false, impact: null, meals: {}, bg: null, bgDur: '', sleep: '', mood: '', note: ''});
export const isDone = e => !!(e.act && e.max != null && e.trig.length);

export function fixEp(e) {
  e.n = Math.min(999, Math.max(1, Math.round(+e.n) || 1));
  e.f = Math.min(e.n, Math.max(0, Math.round(+e.f) || 0));
  if (e.min != null && e.max != null && e.min > e.max) e.min = null;
  return e;
}

// "Scossa adesso": si somma all'episodio aperto se l'ultimo tocco è recente, altrimenti ne apre uno nuovo.
export function quick(eps, now, strong) {
  const t = +now, cur = eps.find(e => !e.del && e.open && e.last && t - e.last >= 0 && t - e.last <= GROUP_MS && e.d === ymd(now));
  if (cur) return {...cur, n: cur.n + 1, f: cur.f + (strong ? 1 : 0), last: t};
  return newEp(now, {f: strong ? 1 : 0, open: true, last: t});
}

export function mergeEps(a, b) {
  const nums = (...v) => v.filter(x => x != null);
  const mx = nums(a.max, b.max), mn = nums(a.min, b.min);
  const first = a.h <= b.h ? a : b;
  return fixEp({...a, h: first.h, n: a.n + b.n, f: a.f + b.f, approx: a.approx || b.approx,
    max: mx.length ? Math.max(...mx) : null, min: mn.length ? Math.min(...mn) : null,
    act: a.act || b.act, trig: [...new Set([...a.trig, ...b.trig])], dur: a.dur || b.dur, eye: a.eye || b.eye,
    note: [a.note, b.note].filter(Boolean).join(' / '), open: false});
}

const byTime = (a, b) => (a.d + a.h).localeCompare(b.d + b.h);
const mean = v => v.length ? v.reduce((s, x) => s + x, 0) / v.length : null;

export function stats(recs, from, to) {
  const live = recs.filter(r => !r.del && r.d >= from && r.d <= to);
  const eps = live.filter(r => r.t === 'ep').sort(byTime);
  const dayRec = new Map(live.filter(r => r.t === 'day').map(r => [r.d, r]));
  const evs = live.filter(r => r.t === 'ev').sort((a, b) => a.d.localeCompare(b.d));
  const days = range(from, to).map(d => ({d, n: 0, f: 0, max: null, eps: [], day: dayRec.get(d) || null, filled: false}));
  const idx = new Map(days.map(x => [x.d, x]));
  const hours = Array.from({length: 24}, () => ({n: 0, f: 0}));
  const act = new Map(), trig = new Map();
  const bump = (m, k, e) => {
    const g = m.get(k) || {k, eps: 0, n: 0, f: 0, max: null};
    g.eps++; g.n += e.n; g.f += e.f; if (e.max != null) g.max = Math.max(g.max ?? 0, e.max);
    m.set(k, g);
  };
  for (const e of eps) {
    const x = idx.get(e.d); x.n += e.n; x.f += e.f; x.eps.push(e);
    if (e.max != null) x.max = Math.max(x.max ?? 0, e.max);
    const h = hours[+e.h.slice(0, 2)]; h.n += e.n; h.f += e.f;
    if (e.act) bump(act, e.act, e);
    for (const k of e.trig) bump(trig, k, e);
  }
  // Un giorno conta nelle medie solo se compilato: ha episodi oppure è segnato "nessuna scossa".
  for (const x of days) x.filled = x.eps.length > 0 || !!x.day?.none;
  const full = days.filter(x => x.filled), sum = k => full.reduce((s, x) => s + x[k], 0);
  const meals = MEALS.map(([k, name]) => {
    const g = {k, name, ok: 0, sc: 0, no: 0};
    for (const x of days) { const s = mealState(x, k, name); if (s) g[s]++; }
    return {...g, tot: g.ok + g.sc + g.no};
  });
  const sort = m => [...m.values()].sort((a, b) => b.n - a.n || b.eps - a.eps || a.k.localeCompare(b.k));
  const maxes = eps.map(e => e.max).filter(x => x != null), impacts = days.map(x => x.day?.impact).filter(x => x != null);
  const bg = days.map(x => x.day?.bg).filter(x => x != null);
  return {from, to, days, eps, evs, hours, filled: full.length, total: sum('n'), strong: sum('f'),
    perDay: full.length ? sum('n') / full.length : null, strongDay: full.length ? sum('f') / full.length : null,
    zero: full.filter(x => !x.n).length, max: maxes.length ? Math.max(...maxes) : null,
    worst: full.reduce((b, x) => x.n > (b?.n ?? 0) ? x : b, null),
    acts: sort(act), trigs: sort(trig), meals,
    slots: SLOTS.map(([name, a, b]) => ({name, a, b, n: hours.slice(a, b).reduce((s, h) => s + h.n, 0), f: hours.slice(a, b).reduce((s, h) => s + h.f, 0)})),
    impact: mean(impacts), impactN: impacts.length, impactMax: impacts.length ? Math.max(...impacts) : null,
    bgAsked: bg.length, bgDays: bg.filter(x => x > 0).length, bgMean: mean(bg.filter(x => x > 0)), eye: eps.filter(e => e.eye).length,
    approx: eps.some(e => e.approx), todo: eps.filter(e => !isDone(e)).length};
}

// Un pasto con un episodio registrato vale "con scosse" anche se la giornata non è stata chiusa.
export function mealState(x, k, name) { return x.eps.some(e => e.act === name) ? 'sc' : x.day?.meals?.[k] || ''; }

// Oltre 62 giorni si passa a medie settimanali, così le colonne restano leggibili.
export function buckets(st) {
  if (st.days.length <= 62) return {weekly: false, list: st.days.map(x => ({from: x.d, to: x.d, n: x.n, f: x.f, max: x.max, filled: x.filled}))};
  const list = [];
  for (let i = 0; i < st.days.length; i += 7) {
    const w = st.days.slice(i, i + 7), full = w.filter(x => x.filled), q = full.length || 1, mx = w.map(x => x.max).filter(x => x != null);
    list.push({from: w[0].d, to: w.at(-1).d, n: full.reduce((s, x) => s + x.n, 0) / q, f: full.reduce((s, x) => s + x.f, 0) / q, max: mx.length ? Math.max(...mx) : null, filled: full.length > 0});
  }
  return {weekly: true, list};
}

export const niceMax = v => { if (v <= 4) return 4; const p = 10 ** Math.floor(Math.log10(v)); return [1, 2, 4, 5, 6, 8, 10].map(k => k * p).find(x => x >= v); };
export const band = v => v == null ? 0 : v <= 3 ? 1 : v <= 6 ? 2 : v <= 8 ? 3 : 4;

export const num = (v, k = 1) => v == null ? '–' : v.toLocaleString('it-IT', {maximumFractionDigits: k});
export const plural = (n, a, b) => `${num(n)} ${n === 1 ? a : b}`;
export const scosse = n => plural(n, 'scossa', 'scosse');

const cell = v => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const csv = rows => '\ufeff' + rows.map(r => r.map(cell).join(';')).join('\r\n') + '\r\n';
export const csvEps = st => csv([['Data', 'Ora', 'Attività', 'Scosse', 'Circa', 'Molto forti', 'Intensità massima', 'Intensità minima', 'Fattori scatenanti', 'Durata', 'Occhio lacrimante o rosso', 'Note'],
  ...st.eps.map(e => [e.d, e.h, e.act, e.n, e.approx ? 'sì' : '', e.f, e.max, e.min, e.trig.join(', '), e.dur, e.eye ? 'sì' : '', e.note])]);
const ML = {ok: 'tranquillo', sc: 'con scosse', no: 'saltato o cambiato'};
export const csvDays = st => csv([['Data', 'Compilato', 'Scosse', 'Molto forti', 'Intensità massima', 'Interferenza 0-10', 'Colazione', 'Pranzo', 'Cena', 'Dolore di fondo 0-10', 'Durata del dolore di fondo', 'Sonno', 'Umore', 'Note'],
  ...st.days.map(x => [x.d, x.filled ? 'sì' : 'no', x.filled ? x.n : '', x.filled ? x.f : '', x.max, x.day?.impact, ...MEALS.map(([k, n]) => ML[mealState(x, k, n)] || ''), x.day?.bg, x.day?.bgDur, x.day?.sleep, x.day?.mood, x.day?.note])]);

// Unione di due versioni della stessa voce: vince la più recente.
export const newer = (a, b) => !a || (b.up || 0) > (a.up || 0);
