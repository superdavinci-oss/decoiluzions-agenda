import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import * as m from '../js/model.js';
const mk = (o) => ({ id: 'abcd1', ...m.normalizeOrder({ status: 'confirmado', date: '2027-03-28', ...o }) });

test('dinero en formato español', () => {
  for (const [t, c] of [['45,50', 4550], ['45.5', 4550], ['1.200', 120000], ['1.200,75 €', 120075], ['', null], ['0', 0], ['19,99', 1999]]) assert.equal(m.parseMoney(t), c, t);
  for (const t of ['abc', '-5', '1,2,3', '4,555']) assert.ok(Number.isNaN(m.parseMoney(t)), t);
  for (const c of [4550, 120075, 5, 100]) assert.equal(m.parseMoney(m.moneyInput(c)), c);
});
test('fechas con cambio de hora y fin de año', () => {
  assert.equal(m.addDays('2027-03-27', 1), '2027-03-28'); assert.equal(m.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(m.daysBetween('2027-03-27', '2027-03-29'), 2); assert.equal(m.startOfWeek('2026-12-27'), '2026-12-21');
  for (const d of ['2027-02-10', '2026-12-26', '2028-02-29']) { const g = m.monthGrid(d); assert.equal(g.length % 7, 0); assert.ok(g.includes(d)); assert.equal(g[0], m.startOfWeek(g[0])); }
  assert.equal(m.isDate('2027-02-30'), false);
});
test('lo pendiente de cobro', () => {
  assert.equal(m.owes(mk({ price: 5000, paid: 2000 })), true); assert.equal(m.pending(mk({ price: 5000, paid: 2000 })), 3000);
  for (const status of ['presupuesto', 'cancelado']) assert.equal(m.owes(mk({ price: 5000, status })), false);
  assert.equal(m.owes(mk({})), false);
});
test('los presupuestos no ocupan hueco', () => assert.equal(m.loadOn([mk({}), { ...mk({ status: 'presupuesto' }), id: 'x' }], '2027-03-28').length, 1));
test('las tareas siguen a la fecha del pedido', () => assert.equal(m.taskDate(mk({ date: '2027-04-10' }), { daysBefore: 3 }), '2027-04-07'));
test('teléfonos para WhatsApp', () => {
  for (const [t, n] of [['600 00 00 01', '34600000001'], ['+34 600000001', '34600000001'], ['0034600000001', '34600000001'], ['+351 912 345 678', '351912345678'], ['123', '']]) assert.equal(m.waNumber(t), n);
});
test('la IA no recibe datos personales', () => {
  const o = mk({ type: 'ambas', client: 'SECRETO1', phone: 'SECRETO2', address: 'SECRETO3', notes: 'SECRETO4', bakery: { what: 'Tarta', text: 'SECRETO5' }, deco: { theme: 'Mar', place: 'SECRETO6' } });
  for (const k in m.AI_TASKS) assert.ok(!m.aiPrompt(o, k).includes('SECRETO'));
});
test('evento de calendario', () => {
  const o = mk({ client: 'Ana; Mar, S.L.', time: '23:30', bakery: { what: 'Tarta 🎂 '.repeat(20) } }), t = m.ics(o);
  assert.match(t, /DTSTART:20270328T233000/); assert.match(t, /DTEND:20270329T003000/); assert.match(t, /TRIGGER:-P1D/);
  for (const l of t.split('\r\n')) assert.ok(Buffer.byteLength(l) <= 75);
  assert.match(m.ics(mk({ time: '' })), /DTSTART;VALUE=DATE:20270328/);
});
test('los datos corruptos no rompen nada', () => {
  for (const x of [null, 5, [], { tasks: 'x', price: -1, date: 'hoy', bakery: 7, type: '__proto__' }]) { const o = m.normalizeOrder(x); assert.equal(o.type, 'reposteria'); assert.equal(o.price, null); assert.deepEqual(o.tasks, []); }
});
test('todo lo necesario se guarda para usar sin internet', () => {
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  const files = JSON.parse(sw.match(/FILES = (\[.*?\]);/s)[1].replace(/'/g, '"')), root = new URL('../', import.meta.url);
  for (const f of files) assert.ok(existsSync(new URL(f, root)), f);
  for (const d of ['js', 'css', 'vendor', 'fonts', 'icons']) for (const f of readdirSync(new URL(d, root))) assert.ok(files.includes(`${d}/${f}`), `${d}/${f}`);
});
