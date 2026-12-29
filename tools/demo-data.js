// Dati inventati per l'anteprima e per le prove: nessuna persona reale.
import * as M from '../model.js';
export function demo(now = new Date(), days = 34, seed = 7) {
  let s = seed; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, pick = a => a[Math.floor(rnd() * a.length)], int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const out = [], t0 = M.ymd(now), up = +now, hmNow = M.hm(now);
  const kinds = [['Colazione', 7, 9, ['Masticare', 'Bevanda calda', 'Mimica facciale']], ['Pranzo', 12, 13, ['Masticare', 'Parlare', 'Mimica facciale', 'Bevanda fredda']], ['Cena', 19, 20, ['Masticare', 'Mimica facciale', 'Parlare']], ['Lavarsi i denti', 8, 9, ['Spazzolino']], ['Conversazione', 10, 18, ['Mimica facciale', 'Parlare']], ['Telefonata', 15, 18, ['Parlare', 'Telefono o cuscino sul viso', 'Mimica facciale']], ['Fuori casa', 9, 17, ['Aria o vento freddo']], ['Riposo', 14, 23, [M.SPONT]]];
  for (let i = days - 1; i >= 0; i--) {
    const d = M.addDays(t0, -i), load = i > 22 ? .35 : i > 9 ? 1 : .55, skip = [30, 17].includes(i), calm = [33, 28, 25, 3].includes(i);
    if (skip) continue;
    const r = {...M.newDay(d), up}; let tot = 0;
    if (!calm) for (const [act, a, b, tr] of kinds) {
      if (rnd() > .35 + load * .45) continue;
      const hh = `${String(int(a, b)).padStart(2, '0')}:${String(int(0, 11) * 5).padStart(2, '0')}`; if (!i && hh > hmNow) continue;
      const n = Math.max(1, Math.round(int(1, 11) * load * (['Pranzo', 'Cena'].includes(act) ? 1.3 : .8))), max = Math.min(10, int(3, 7) + (load > .9 ? int(0, 3) : int(0, 1)));
      const e = M.fixEp({...M.newEp(now), id: 'demo' + i + act.length + a, d, h: hh, n, approx: n > 8, f: max >= 8 ? int(1, 2) : 0, max, min: rnd() > .5 ? Math.max(1, max - int(2, 4)) : null, act, trig: [...new Set([tr[0], ...(rnd() > .5 ? [pick(tr)] : [])])], dur: rnd() > .6 ? 'Pochi secondi' : '', eye: max >= 9 && rnd() > .5, up});
      out.push(e); tot += n;
    }
    if (i) out.push({...r, none: tot === 0, impact: Math.min(10, tot ? Math.round(1 + tot / 5) : 0), meals: {c: 'ok', p: load > .9 && rnd() > .7 ? 'no' : 'ok', s: 'ok'}, bg: i > 26 ? int(2, 4) : 0, bgDur: i > 26 ? 'Alcune ore' : '', sleep: pick(['Bene', 'Bene', 'Così così']), note: i === 14 ? 'Giornata di vento, sciarpa sul viso.' : ''});
  }
  const last = {...M.newEp(now), id: 'demo-now', h: M.hm(new Date(+now - 4 * 60e3)), d: M.ymd(new Date(+now - 4 * 60e3)), n: 3, f: 1, open: true, last: +now - 4 * 60e3, up};
  out.push(last, {id: 'demo-ev', t: 'ev', d: M.addDays(t0, -9), kind: 'Visita', note: 'Controllo dal neurologo', up});
  return out;
}
