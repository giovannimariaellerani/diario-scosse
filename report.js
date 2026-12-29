// PDF per il neurologo: una o due pagine A4, nessun nome (c'è una riga da compilare a mano).
import {MEALS, buckets, niceMax, num, toDate, band} from './model.js';

const loadLib = () => globalThis.jspdf ? Promise.resolve() : new Promise((ok, no) => {
  const s = document.createElement('script'); s.src = new URL('vendor/jspdf.umd.min.js', document.baseURI).href;
  s.onload = ok; s.onerror = () => no(new Error('libreria PDF non disponibile')); document.head.append(s);
});
const clean = s => String(s ?? '').replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/…/g, '...').replace(/[^\n\x20-\x7e\xa0-\xff]/g, '').trim();
export const itDate = (d, o = {day: 'numeric', month: 'long', year: 'numeric'}) => toDate(d).toLocaleDateString('it-IT', o);
const dm = d => { const [, m, g] = d.split('-'); return `${+g}/${+m}`; };
const INK = [11, 26, 63], MUT = [81, 96, 138], LINE = [213, 220, 240], REST = [47, 75, 208], HOT = [244, 122, 31], NAVY = [11, 31, 75];
const RAMP = {0: [255, 255, 255], 1: [255, 233, 176], 2: [255, 194, 51], 3: [244, 122, 31], 4: [168, 58, 8]};

export async function pdf(st, {notes = true, made = new Date()} = {}) {
  await loadLib();
  const doc = new globalThis.jspdf.jsPDF({unit: 'mm', format: 'a4'}), L = 16, R = 194, W = R - L;
  let y = 0;
  const font = (size, bold, col = INK) => { doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size); doc.setTextColor(...col); };
  const text = (s, x, yy, o) => doc.text(clean(s), x, yy, o);
  const fill = (c, x, yy, w, h, r = 0) => { doc.setFillColor(...c); r ? doc.roundedRect(x, yy, w, h, r, r, 'F') : doc.rect(x, yy, w, h, 'F'); };
  const line = (x1, y1, x2, y2, c = LINE) => { doc.setDrawColor(...c); doc.setLineWidth(.2); doc.line(x1, y1, x2, y2); };
  const need = h => { if (y + h > 280) { doc.addPage(); y = 20; } };
  const head = (s, sub) => { font(12.5, true, NAVY); text(s, L, y); if (sub) { font(9, false, MUT); text(sub, L, y + 4.6); y += 4.6; } y += 5; };
  const legend = (x, yy) => { font(8.5, false, MUT); fill(REST, x, yy - 2.4, 3, 3); text('altre scosse', x + 4.2, yy); fill(HOT, x + 27, yy - 2.4, 3, 3); text('molto forti', x + 31.2, yy); };
  // Colonne impilate: in basso le molto forti, sopra le altre.
  const columns = (list, x0, w, h, {labels, every}) => {
    const top = niceMax(Math.max(1, ...list.map(b => b.n))), base = y + h, bw = w / list.length, cw = Math.min(6, bw - Math.min(.7, bw * .25));
    font(8, false, MUT);
    for (const k of [0, .5, 1]) { const yy = base - h * k; line(x0, yy, x0 + w, yy); text(num(top * k), x0 - 1.5, yy + 1, {align: 'right'}); }
    list.forEach((b, i) => {
      const x = x0 + i * bw + (bw - cw) / 2, hf = b.f / top * h, hn = (b.n - b.f) / top * h;
      if (hf > 0) fill(HOT, x, base - hf, cw, hf);
      if (hn > 0) fill(REST, x, base - hf - hn, cw, Math.max(.2, hn - (hf > 0 ? .3 : 0)));
      if (labels && i % every === 0) { font(8, false, MUT); text(labels(b, i), x + cw / 2, base + 4, {align: 'center'}); }
    });
    y = base + 4;
  };

  fill(NAVY, 0, 0, 210, 27);
  font(18, true, [255, 255, 255]); text('Diario delle scosse', L, 12.5);
  font(10.5, false, [255, 214, 112]); text(`Sintesi per la visita, dal ${itDate(st.from)} al ${itDate(st.to)}`, L, 19.5);
  font(10, false); y = 35; text('Nome:', L, y); line(L + 12, y + .6, L + 84, y + .6, MUT); text('Data di nascita:', L + 90, y); line(L + 117, y + .6, R, y + .6, MUT);
  y = 47;

  const box = [[num(st.perDay), 'scosse al giorno', 'in media'], [num(st.strongDay), 'molto forti al giorno', 'in media'], [num(st.max, 0), 'intensità massima', 'da 1 a 10'], [`${st.zero} su ${st.filled}`, 'giorni senza scosse', 'tra quelli compilati']];
  box.forEach(([a, b, c], i) => { const x = L + i * W / 4; font(19, true, NAVY); text(a, x, y); font(9, true); text(b, x, y + 5); font(8.5, false, MUT); text(c, x, y + 9); });
  y += 15; font(9, false, MUT);
  text(`Giorni compilati: ${st.filled} su ${st.days.length}. Le medie escludono quelli non compilati. Scosse registrate: ${num(st.total)}${st.approx ? ' (in parte approssimate)' : ''}.`, L, y);
  y += 9;

  const bk = buckets(st);
  head('Andamento', bk.weekly ? 'Scosse al giorno, media di ogni settimana' : 'Scosse per giorno'); legend(R - 50, y - 4.6);
  columns(bk.list, L + 8, W - 8, 32, {labels: b => dm(b.from), every: Math.max(1, Math.ceil(bk.list.length / 12))});
  y += 2.5; const bw = (W - 8) / bk.list.length;
  bk.list.forEach((b, i) => { const x = L + 8 + i * bw, g = Math.min(.5, bw * .2); if (b.max != null) fill(RAMP[band(b.max)], x + g / 2, y, bw - g, 3.2); });
  for (const e of st.evs) { const i = bk.list.findIndex(b => e.d >= b.from && e.d <= b.to); if (i >= 0) { const x = L + 8 + (i + .5) * bw; doc.setLineDashPattern([1, .8], 0); line(x, y - 38.5, x, y - 6.5, MUT); doc.setLineDashPattern([], 0); } }
  y += 7; font(8.5, false, MUT); text('Striscia: intensità massima.', L + 8, y);
  [['1-3', 1], ['4-6', 2], ['7-8', 3], ['9-10', 4]].forEach(([s, k], i) => { fill(RAMP[k], L + 54 + i * 16, y - 2.5, 3, 3); text(s, L + 58.2 + i * 16, y); });
  if (st.evs.length) text('Linee tratteggiate: visite ed eventi.', R, y, {align: 'right'});
  y += 10;

  head('Orari', 'Scosse per ora di inizio dell\'episodio');
  columns(st.hours, L + 8, W - 8, 20, {labels: (b, i) => String(i), every: 3});
  y += 5; font(9, false); text(st.slots.slice(1).concat(st.slots[0]).map(s => `${s.name} (${s.a}-${s.b}): ${s.n}`).join('     '), L + 8, y); y += 10;

  const table = (cols, rows, x, w) => {
    const yy = y; font(8.5, true, MUT); cols.forEach(c => text(c.h, x + c.x * w, y, {align: c.r ? 'right' : 'left'})); y += 1.6; line(x, y, x + w, y, MUT); y += 4;
    for (const r of rows) { font(9.5, false); cols.forEach((c, i) => text(r[i], x + c.x * w, y, {align: c.r ? 'right' : 'left'})); line(x, y + 1.6, x + w, y + 1.6); y += 5.4; }
    const end = y; y = yy; return end;
  };
  const half = (W - 10) / 2, gcols = n => [{h: n, x: 0}, {h: 'Episodi', x: .66, r: 1}, {h: 'Scosse', x: .84, r: 1}, {h: 'Max', x: 1, r: 1}];
  const grow = g => [g.k.length > 24 ? g.k.slice(0, 23) + '.' : g.k, num(g.eps), num(g.n), g.max ?? '-'];
  const A = st.acts.slice(0, 7), T = st.trigs.slice(0, 7);
  need(14 + 5.4 * Math.max(A.length, T.length, 1));
  font(12.5, true, NAVY); text('Durante che cosa', L, y); text('Fattori scatenanti', L + half + 10, y); y += 6;
  const e1 = table(gcols('Attività'), A.length ? A.map(grow) : [['Nessuna indicata', '', '', '']], L, half), e2 = table(gcols('Fattore'), T.length ? T.map(grow) : [['Nessuno indicato', '', '', '']], L + half + 10, half);
  y = Math.max(e1, e2); font(8.5, false, MUT); text('Un episodio può avere più fattori: in quel caso le sue scosse sono contate per ognuno.', L, y); y += 10;

  need(34); head('Pasti e vita quotidiana');
  const mr = st.meals.map(m => [m.name, m.tot ? `${m.sc} su ${m.tot}` : '-', m.tot ? `${m.ok} su ${m.tot}` : '-', m.tot ? `${m.no} su ${m.tot}` : '-']);
  y = table([{h: 'Pasto', x: 0}, {h: 'Con scosse', x: .4, r: 1}, {h: 'Tranquillo', x: .65, r: 1}, {h: 'Saltato o cambiato per il dolore', x: 1, r: 1}], mr, L, W) + 2;
  font(9.5, false);
  const facts = [
    st.impactN ? `Interferenza con la giornata (0-10): media ${num(st.impact)}, massimo ${st.impactMax}, su ${st.impactN} giorni.` : 'Interferenza con la giornata: non registrata.',
    st.bgAsked ? `Dolore di fondo tra le scosse: ${st.bgDays} giorni su ${st.bgAsked} registrati${st.bgDays ? `, intensità media ${num(st.bgMean)}` : ''}.` : 'Dolore di fondo tra le scosse: non registrato.',
    `Occhio lacrimante o rosso: ${st.eye} episodi su ${st.eps.length}.`];
  for (const f of facts) { text(f, L, y); y += 5; } y += 5;

  const top = st.eps.filter(e => e.max != null).sort((a, b) => b.max - a.max || b.f - a.f || b.n - a.n).slice(0, 8);
  if (top.length) {
    need(16 + 5.4 * top.length); head('Episodi più intensi');
    y = table([{h: 'Quando', x: 0}, {h: 'Scosse', x: .23, r: 1}, {h: 'Molto forti', x: .34, r: 1}, {h: 'Max', x: .41, r: 1}, {h: 'Attività', x: .44}, {h: 'Fattori', x: .64}],
      top.map(e => { const t = clean(e.trig.join(', ')); return [`${itDate(e.d, {day: 'numeric', month: 'short'})}, ${e.h}`, `${e.approx ? 'circa ' : ''}${e.n}`, String(e.f), String(e.max), e.act.slice(0, 20), t.length > 38 ? t.slice(0, 36) + '...' : t]; }), L, W) + 5;
  }
  const para = (title, rows) => {
    if (!rows.length) return; need(16); head(title);
    for (const [d, s] of rows) { font(9.5, false); const ls = doc.splitTextToSize(clean(s), W - 24); need(ls.length * 4.6 + 2); font(9.5, true); text(itDate(d, {day: 'numeric', month: 'short'}), L, y); font(9.5, false); doc.text(ls, L + 24, y); y += ls.length * 4.6 + 1.6; } y += 5;
  };
  para('Visite ed eventi', st.evs.map(e => [e.d, `${e.kind}${e.note ? ': ' + e.note : ''}`]));
  if (notes) para('Note', st.days.flatMap(x => [...x.eps.filter(e => e.note).map(e => [x.d, `${e.h} ${e.act ? e.act + ': ' : ''}${e.note}`]), ...(x.day?.note ? [[x.d, x.day.note]] : [])]));

  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) { doc.setPage(i); line(L, 285, R, 285); font(8, false, MUT); text(`Dati riferiti dalla paziente, creato il ${made.toLocaleDateString('it-IT')}. Diario personale, non è uno strumento clinico validato.`, L, 289.5); text(`${i} di ${n}`, R, 289.5, {align: 'right'}); }
  return doc.output('blob');
}
