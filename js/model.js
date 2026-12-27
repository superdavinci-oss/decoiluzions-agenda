// Lógica pura: fechas, dinero, pedidos y textos. Sin acceso a pantalla ni a datos.

export const TYPES = { reposteria: 'Repostería', decoracion: 'Decoración', ambas: 'Repostería y decoración' };
export const STATUSES = {
  presupuesto: 'Presupuesto',
  confirmado: 'Confirmado',
  preparacion: 'En preparación',
  entregado: 'Entregado',
  cancelado: 'Cancelado',
};
export const DEFAULT_SETTINGS = { maxPerDay: 3, phone: '', email: '', instagram: '@decoiluzions' };

export const hasBakery = (o) => o.type !== 'decoracion';
export const hasDeco = (o) => o.type !== 'reposteria';
export const isActive = (o) => o.status === 'confirmado' || o.status === 'preparacion';

/* ---------- Fechas (siempre texto local AAAA-MM-DD) ---------- */
const pad = (n) => String(n).padStart(2, '0');
export const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fromISO = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
export const today = () => toISO(new Date());
export const addDays = (s, n) => { const d = fromISO(s); d.setDate(d.getDate() + n); return toISO(d); };
export const daysBetween = (a, b) => Math.round((fromISO(b) - fromISO(a)) / 86400000);
export const startOfWeek = (s) => addDays(s, -((fromISO(s).getDay() + 6) % 7));
export const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && toISO(fromISO(s)) === s;
export const isTime = (s) => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
const fmt = (opts) => { const f = new Intl.DateTimeFormat('es-ES', opts); return (s) => f.format(fromISO(s)); };
export const longDate = fmt({ weekday: 'long', day: 'numeric', month: 'long' });
export const shortDate = fmt({ weekday: 'short', day: 'numeric', month: 'short' });
export const monthName = fmt({ month: 'long', year: 'numeric' });
export const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
export function relativeDate(s, now = today()) {
  const n = daysBetween(now, s);
  if (n === 0) return 'Hoy';
  if (n === 1) return 'Mañana';
  if (n === -1) return 'Ayer';
  return cap(shortDate(s));
}
export function monthGrid(s) {
  const first = s.slice(0, 8) + '01';
  const start = startOfWeek(first);
  const next = fromISO(first); next.setMonth(next.getMonth() + 1);
  const weeks = Math.ceil(daysBetween(start, toISO(next)) / 7);
  return Array.from({ length: weeks * 7 }, (_, i) => addDays(start, i));
}

/* ---------- Dinero (siempre céntimos enteros; null = sin indicar) ---------- */
export function parseMoney(text) {
  let t = String(text ?? '').replace(/[€\s]/g, '');
  if (!t) return null;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return NaN;
  return Math.round(Number(t) * 100);
}
const eur = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' });
export const money = (c) => (c == null ? '—' : eur.format(c / 100));
export const moneyInput = (c) => (c == null ? '' : (c / 100).toFixed(2).replace('.', ',').replace(',00', ''));
export const pending = (o) => (o.price == null ? 0 : Math.max(0, o.price - (o.paid || 0)));
export const owes = (o) => (isActive(o) || o.status === 'entregado') && pending(o) > 0;

/* ---------- Pedidos ---------- */
const str = (v, max = 2000) => (typeof v === 'string' ? v.slice(0, max) : '');
const cents = (v) => (Number.isSafeInteger(v) && v >= 0 ? v : null);
export const validId = (id) => typeof id === 'string' && /^[A-Za-z0-9_-]{4,80}$/.test(id);

// Todo lo que entra (formulario, copia, nube) pasa por aquí.
export function normalizeOrder(o = {}) {
  o = o && typeof o === 'object' ? o : {};
  const b = o.bakery || {}, d = o.deco || {};
  return {
    client: str(o.client, 120), phone: str(o.phone, 40),
    type: Object.hasOwn(TYPES, o.type) ? o.type : 'reposteria',
    status: Object.hasOwn(STATUSES, o.status) ? o.status : 'presupuesto',
    occasion: str(o.occasion, 200),
    date: isDate(o.date) ? o.date : '', time: isTime(o.time) ? o.time : '',
    delivery: o.delivery === 'entrega' ? 'entrega' : 'recogida',
    address: str(o.address, 300), notes: str(o.notes, 5000),
    price: cents(o.price), paid: cents(o.paid) ?? 0,
    bakery: {
      what: str(b.what, 300), servings: str(b.servings, 60), flavor: str(b.flavor, 200),
      filling: str(b.filling, 200), text: str(b.text, 300), allergies: str(b.allergies, 500),
    },
    deco: {
      theme: str(d.theme, 300), colors: str(d.colors, 200), place: str(d.place, 300),
      setupTime: isTime(d.setupTime) ? d.setupTime : '',
      rental: str(d.rental, 1000),
      pickupDate: isDate(d.pickupDate) ? d.pickupDate : '', pickupTime: isTime(d.pickupTime) ? d.pickupTime : '',
      returned: d.returned === true,
    },
    quote: { deposit: cents(o.quote?.deposit), validUntil: isDate(o.quote?.validUntil) ? o.quote.validUntil : '' },
    tasks: (Array.isArray(o.tasks) ? o.tasks : []).slice(0, 60).map((t) => ({
      text: str(t?.text, 200),
      daysBefore: Number.isInteger(t?.daysBefore) ? Math.min(60, Math.max(0, t.daysBefore)) : 0,
      done: t?.done === true,
    })).filter((t) => t.text.trim()),
  };
}

export function suggestedTasks(type) {
  const list = [];
  if (type !== 'decoracion') list.push({ text: 'Comprar ingredientes', daysBefore: 3 }, { text: 'Hornear', daysBefore: 1 });
  if (type !== 'reposteria') list.push({ text: 'Comprar material de decoración', daysBefore: 5 }, { text: 'Preparar decoración y revisar material', daysBefore: 1 });
  return list.sort((a, b) => b.daysBefore - a.daysBefore).map((t) => ({ ...t, done: false }));
}

export const taskDate = (o, t) => (o.date ? addDays(o.date, -t.daysBefore) : '');
export const title = (o) => {
  const main = [hasBakery(o) && o.bakery.what, hasDeco(o) && o.deco.theme && `Decoración ${o.deco.theme}`].filter(Boolean).join(' + ');
  return main || o.occasion || TYPES[o.type];
};
export const byWhen = (a, b) => (a.date + (a.time || '99')).localeCompare(b.date + (b.time || '99'));

// Pedidos en firme de ese día (los presupuestos no ocupan hueco).
export const loadOn = (orders, date, exceptId) => orders.filter((o) => o.date === date && isActive(o) && o.id !== exceptId);

export function openTasks(orders) {
  const out = [];
  for (const o of orders) if (isActive(o)) o.tasks.forEach((t, index) => {
    if (!t.done) out.push({ order: o, task: t, index, date: taskDate(o, t) });
  });
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
export const openReturns = (orders) => orders
  .filter((o) => hasDeco(o) && o.deco.rental.trim() && !o.deco.returned && o.deco.pickupDate && (isActive(o) || o.status === 'entregado'))
  .sort((a, b) => a.deco.pickupDate.localeCompare(b.deco.pickupDate));

/* ---------- Clientes (salen de los pedidos; no hay fichas aparte) ---------- */
export const plain = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/\s+/g, ' ');
// Se agrupa por teléfono. Sin teléfono, por nombre, salvo que ese nombre lo compartan varios clientes.
export function customers(orders) {
  const groups = new Map(), byName = new Map();
  const add = (key, o) => { if (!groups.has(key)) groups.set(key, []); groups.get(key).push(o); };
  const named = orders.filter((o) => o.client.trim());
  for (const o of named) {
    const tel = waNumber(o.phone); if (!tel) continue;
    add(tel, o);
    const n = plain(o.client); if (!byName.has(n)) byName.set(n, new Set()); byName.get(n).add(tel);
  }
  for (const o of named) if (!waNumber(o.phone)) {
    const n = plain(o.client), tels = [...(byName.get(n) || [])];
    add(tels.length === 1 ? tels[0] : `n:${n}`, o);
  }
  return [...groups.values()].map((l) => {
    l.sort((a, b) => byWhen(b, a));
    const last = (f) => l.map(f).find((v) => v.trim()) || '';
    return { id: l[0].id, name: l[0].client, phone: last((o) => o.phone), address: last((o) => o.address), allergies: last((o) => o.bakery.allergies),
      orders: l, done: l.filter((o) => o.status !== 'cancelado' && o.status !== 'presupuesto').length, owed: l.reduce((a, o) => a + (owes(o) ? pending(o) : 0), 0) };
  }).sort((a, b) => plain(a.name).localeCompare(plain(b.name)));
}
export const customerOf = (orders, id) => customers(orders).find((c) => c.orders.some((o) => o.id === id));
export function searchCustomers(list, text) {
  const q = plain(text), d = text.replace(/\D/g, '');
  if (q.length < 2) return [];
  return list.filter((c) => plain(c.name).split(' ').some((_, i, w) => w.slice(i).join(' ').startsWith(q)) || (d.length > 2 && c.phone.replace(/\D/g, '').includes(d)));
}

/* ---------- WhatsApp ---------- */
export function waNumber(phone) {
  let n = String(phone || '').trim();
  const intl = n.startsWith('+') || n.startsWith('00');
  n = n.replace(/\D/g, '');
  if (n.startsWith('00')) n = n.slice(2);
  if (!intl && n.length === 9) n = '34' + n;
  return n.length >= 10 && n.length <= 15 ? n : '';
}
const firstName = (o) => o.client.trim().split(/\s+/)[0] || '';
const when = (o) => (o.date ? `${longDate(o.date)}${o.time ? ` a las ${o.time}` : ''}` : 'fecha por concretar');
const what = (o) => (hasBakery(o) && o.bakery.what) || (hasDeco(o) && o.deco.theme && `la decoración ${o.deco.theme}`) || 'tu pedido';
export const MESSAGES = {
  presupuesto: { label: 'Presupuesto', text: (o) => `¡Hola ${firstName(o)}! 🎈 Te paso el presupuesto:\n\n${summary(o)}\n\nPrecio: ${money(o.price)}\n\n¿Te lo reservo?` },
  confirmacion: { label: 'Confirmación', text: (o) => `¡Hola ${firstName(o)}! 🎉 Tu pedido queda confirmado:\n\n${summary(o)}${o.price != null ? `\n\nTotal: ${money(o.price)}\nPagado: ${money(o.paid)}\nPendiente: ${money(pending(o))}` : ''}\n\n¡Gracias por confiar en nosotros! ✨` },
  recordatorio: { label: 'Recordatorio', text: (o) => `¡Hola ${firstName(o)}! Te recuerdo que ${o.delivery === 'entrega' ? 'te llevamos' : 'puedes recoger'} ${what(o)} el ${when(o)}. ¿Todo bien por tu parte? 😊` },
  pago: { label: 'Pago pendiente', text: (o) => `¡Hola ${firstName(o)}! De tu pedido del ${when(o)} quedan pendientes ${money(pending(o))}. ¡Gracias! 😊` },
  vacio: { label: 'En blanco', text: (o) => `¡Hola ${firstName(o)}! ` },
};
export function summary(o) {
  const L = [];
  const add = (k, v) => v && L.push(`• ${k}: ${v}`);
  add('Fecha', when(o));
  if (hasBakery(o)) {
    add('Repostería', [o.bakery.what, o.bakery.servings && `${o.bakery.servings} raciones`].filter(Boolean).join(', '));
    add('Sabor', [o.bakery.flavor, o.bakery.filling && `relleno de ${o.bakery.filling}`].filter(Boolean).join(', '));
    add('Texto', o.bakery.text); add('Alergias', o.bakery.allergies);
  }
  if (hasDeco(o)) { add('Decoración', [o.deco.theme, o.deco.colors].filter(Boolean).join(', ')); add('Lugar', o.deco.place); add('Montaje', o.deco.setupTime); }
  add(o.delivery === 'entrega' ? 'Entrega' : 'Recogida', o.delivery === 'entrega' ? o.address || 'a domicilio' : 'en persona');
  return L.join('\n');
}

/* ---------- Texto para IA: sin nombre, teléfono, dirección, lugar, notas ni texto de la tarta ---------- */
export const AI_TASKS = {
  ideas: { label: 'Ideas de diseño', ask: 'Dame 5 ideas originales y realizables para este encargo, con materiales y nivel de dificultad.' },
  compra: { label: 'Lista de la compra', ask: 'Prepara la lista de la compra con cantidades aproximadas para este encargo. Señala lo que dependa de la receta y respeta las alergias indicadas.' },
  instagram: { label: 'Texto para Instagram', ask: 'Escribe 3 textos breves y cercanos para publicar este trabajo en Instagram, con pocas etiquetas y emojis.' },
};
export function aiPrompt(o, key) {
  const L = [];
  const add = (k, v) => v && L.push(`- ${k}: ${v}`);
  add('Tipo', TYPES[o.type]); add('Celebración', o.occasion);
  if (hasBakery(o)) { add('Producto', o.bakery.what); add('Raciones', o.bakery.servings); add('Sabor', o.bakery.flavor); add('Relleno', o.bakery.filling); add('Alergias', o.bakery.allergies); }
  if (hasDeco(o)) { add('Temática', o.deco.theme); add('Colores', o.deco.colors); }
  return `Tengo un pequeño negocio de repostería personalizada y decoración de eventos en España.\n\n${AI_TASKS[key].ask}\n\nEncargo:\n${L.join('\n')}`;
}

/* ---------- Calendario ---------- */
const eventTitle = (o) => `${title(o)} · ${o.client}`;
const eventStart = (o) => (hasDeco(o) && o.deco.setupTime && (!o.time || o.deco.setupTime < o.time) ? o.deco.setupTime : o.time);
function eventTimes(o) {
  const t = eventStart(o), day = o.date.replace(/-/g, '');
  if (!t) return { allDay: true, start: day, end: addDays(o.date, 1).replace(/-/g, '') };
  const d = fromISO(o.date); const [h, m] = t.split(':').map(Number); d.setHours(h + 1, m);
  return { start: `${day}T${t.replace(':', '')}00`, end: `${toISO(d).replace(/-/g, '')}T${pad(d.getHours())}${pad(d.getMinutes())}00` };
}
const eventPlace = (o) => (o.delivery === 'entrega' && o.address) || (hasDeco(o) && o.deco.place) || '';
export function googleCalendarUrl(o) {
  const t = eventTimes(o);
  const q = new URLSearchParams({ action: 'TEMPLATE', text: eventTitle(o), dates: `${t.start}/${t.end}`, details: summary(o), location: eventPlace(o), ctz: 'Europe/Madrid' });
  return `https://calendar.google.com/calendar/render?${q}`;
}
const icsText = (s) => String(s).replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
// RFC 5545: líneas de 75 octetos como máximo.
function fold(line) {
  const enc = new TextEncoder(); let out = '', n = 0;
  for (const ch of line) { const k = enc.encode(ch).length; if (n + k > 73) { out += '\r\n '; n = 1; } out += ch; n += k; }
  return out;
}
export function ics(o, stamp = new Date()) {
  const t = eventTimes(o), v = t.allDay ? ';VALUE=DATE' : '';
  const alarm = (trigger, text) => ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(text)}`, `TRIGGER:${trigger}`, 'END:VALARM'];
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Decoiluzions//Agenda//ES', 'BEGIN:VEVENT',
    `UID:${o.id}@decoiluzions-agenda`, `DTSTAMP:${stamp.toISOString().replace(/[-:]|\.\d+/g, '')}`,
    `DTSTART${v}:${t.start}`, `DTEND${v}:${t.end}`, `SUMMARY:${icsText(eventTitle(o))}`,
    `DESCRIPTION:${icsText(summary(o))}`, `LOCATION:${icsText(eventPlace(o))}`,
    ...alarm(t.allDay ? '-PT14H' : '-P1D', `Mañana: ${eventTitle(o)}`), ...(t.allDay ? [] : alarm('-PT2H', eventTitle(o))),
    'END:VEVENT', 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
}
