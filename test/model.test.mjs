import test from 'node:test'; import assert from 'node:assert/strict';
import * as M from '../model.js'; import * as Net from '../sync.js';
const at = s => new Date(2026, 11, 29, ...s.split(':').map(Number));
const ep = (d, h, x) => M.fixEp({...M.newEp(at('10:00')), d, h, ...x});

test('scossa adesso: tocchi entro 10 minuti si sommano, poi nuovo episodio', () => {
  const a = M.quick([], at('13:10'), false), b = M.quick([a], at('13:18'), true), c = M.quick([b], at('13:27'), false), d = M.quick([c], at('13:38'), false);
  assert.deepEqual([a.n, a.f, b.id === a.id, b.n, b.f, c.id === a.id, c.n, c.h], [1, 0, true, 2, 1, true, 3, '13:10']);
  assert.notEqual(d.id, a.id); assert.equal(d.n, 1);
  assert.notEqual(M.quick([{...a, open: false}], at('13:11')).id, a.id, 'un episodio già dettagliato non si riapre');
  assert.notEqual(M.quick([{...a, del: true}], at('13:11')).id, a.id);
});
test('coerenza: molto forti mai più del totale, minima mai sopra la massima', () => {
  assert.equal(M.fixEp({n: 3, f: 9}).f, 3); assert.equal(M.fixEp({n: 'x', f: 0}).n, 1); assert.equal(M.fixEp({n: 2, f: 0, min: 8, max: 5}).min, null);
});
test('unione di due episodi', () => {
  const m = M.mergeEps(ep('2026-12-29', '13:00', {n: 3, f: 1, max: 6, min: 3, act: 'Pranzo', trig: ['Masticare']}), ep('2026-12-29', '13:25', {n: 5, f: 1, max: 9, trig: ['Mimica facciale']}));
  assert.deepEqual([m.h, m.n, m.f, m.max, m.min, m.act, m.trig], ['13:00', 8, 2, 9, 3, 'Pranzo', ['Masticare', 'Mimica facciale']]);
});
test('statistiche: i giorni non compilati restano fuori dalle medie', () => {
  const recs = [ep('2026-12-20', '13:10', {n: 8, f: 1, max: 9, min: 4, act: 'Pranzo', trig: ['Masticare', 'Mimica facciale']}), ep('2026-12-20', '20:00', {n: 2, max: 5, act: 'Cena', trig: ['Mimica facciale']}),
    ep('2026-12-22', '08:00', {n: 5, max: 6, act: 'Lavarsi i denti', trig: ['Spazzolino']}), {...ep('2026-12-22', '09:00', {n: 50}), del: true},
    {...M.newDay('2026-12-21'), none: true, impact: 0, meals: {p: 'ok'}, bg: 0}, {...M.newDay('2026-12-20'), impact: 6, meals: {p: 'ok', c: 'no'}, bg: 3}, {...M.newDay('2026-12-23'), impact: 3}, ep('2026-12-01', '10:00', {n: 99})];
  const s = M.stats(recs, '2026-12-20', '2026-12-24');
  assert.deepEqual([s.days.length, s.filled, s.total, s.strong, s.perDay, s.zero, s.max], [5, 3, 15, 1, 5, 1, 9]);
  assert.deepEqual(s.trigs.map(g => [g.k, g.eps, g.n]), [['Mimica facciale', 2, 10], ['Masticare', 1, 8], ['Spazzolino', 1, 5]]);
  const lunch = s.meals[1]; assert.deepEqual([lunch.sc, lunch.ok, lunch.tot], [1, 1, 2], 'il pranzo con episodio vale "con scosse" anche se segnato tranquillo');
  assert.deepEqual([s.impact, s.impactN, s.bgDays, s.bgAsked], [3, 3, 1, 2]);
  assert.deepEqual(s.slots.map(x => x.n), [0, 5, 8, 2]); assert.equal(s.hours.reduce((a, h) => a + h.n, 0), s.total);
});
test('periodi lunghi: medie settimanali sui soli giorni compilati', () => {
  const s = M.stats([ep('2026-10-01', '10:00', {n: 10}), ep('2026-10-02', '10:00', {n: 20})], '2026-10-01', '2026-12-29'), b = M.buckets(s);
  assert.equal(b.weekly, true); assert.equal(b.list[0].n, 15); assert.equal(b.list[1].filled, false);
});
test('date: cambio dell’ora legale e di mese', () => {
  assert.equal(M.addDays('2026-10-25', 1), '2026-10-26'); assert.equal(M.addDays('2027-03-28', 1), '2027-03-29'); assert.equal(M.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(M.range('2026-10-20', '2026-10-31').length, 12);
});
test('CSV: separatori, virgolette e formule neutralizzate', () => {
  const s = M.stats([ep('2026-12-20', '13:10', {n: 8, max: 9, act: 'Pranzo', note: '=1+1; "forte"\nsì'})], '2026-12-20', '2026-12-20'), c = M.csvEps(s);
  assert.ok(c.startsWith('\ufeffData;Ora')); assert.ok(c.includes(`"'=1+1; ""forte""\nsì"`)); assert.equal(M.csvDays(s).trim().split('\r\n').length, 2);
});
test('cifratura: si legge solo con lo stesso segreto e sulla stessa voce', async () => {
  const a = Net.newSecret(), k = await Net.keys(a), k2 = await Net.keys(a), other = await Net.keys(Net.newSecret());
  assert.ok(Net.validSecret(a)); assert.equal(k.id, k2.id); assert.equal(k.id.length, 43); assert.notEqual(k.id, a);
  const r = {id: 'x1', note: 'però è così'}, c = await Net.seal(k, r);
  assert.ok(!c.includes('note')); assert.deepEqual(await Net.unseal(k2, 'x1', c), r);
  await assert.rejects(Net.unseal(other, 'x1', c)); await assert.rejects(Net.unseal(k, 'x2', c));
});
