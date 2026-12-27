import * as m from './model.js';
import * as db from './db.js';
import * as cloud from './sync.js';
import { drawQuote } from './quote.js';
import { showGift } from './gift.js';

/* ---------- Utilidades ---------- */
const $ = (s, r = document) => r.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
// Plantilla que protege todo lo que se inserta, salvo otros trozos ya creados con h``.
class Html { constructor(s) { this.s = s; } toString() { return this.s; } }
const put = (v) => (v == null || v === false ? '' : v instanceof Html ? v.s : Array.isArray(v) ? v.map(put).join('') : esc(v));
const h = (st, ...v) => new Html(st.reduce((a, s, i) => a + s + (i < v.length ? put(v[i]) : ''), ''));
const ICON = {
  back: '<path d="M15 5l-7 7 7 7"/>', next: '<path d="M9 5l7 7-7 7"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', plus: '<path d="M12 5v14M5 12h14"/>',
  cal: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>', list: '<rect x="4" y="3" width="16" height="18" rx="3"/><path d="M8 8h8M8 12h8M8 16h5"/>',
  check: '<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M8 12l3 3 5-6"/>', gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4M5 5l3 3M16 16l3 3M19 5l-3 3M8 16l-3 3"/>',
  edit: '<path d="M4 20l1-5L16 4l4 4L9 19z"/>',
};
const icon = (n) => new Html(`<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[n]}</svg>`);

let orders = [], settings = { ...m.DEFAULT_SETTINGS }, hasSamples = false, backupAt = 0, firstUse = 0;
const ui = { mode: 'hoy', date: m.today(), filter: 'activos', q: '', cq: '', dirtyForm: false };
const find = (id) => orders.find((o) => o.id === id);

async function load() {
  const recs = await db.byKind('order');
  orders = recs.map((r) => ({ ...m.normalizeOrder(r.data), id: r.id, sample: r.sample })).sort(m.byWhen);
  hasSamples = recs.some((r) => r.sample);
  settings = { ...m.DEFAULT_SETTINGS, ...(await db.byKind('settings'))[0]?.data };
  backupAt = (await db.getMeta('backupAt')) || 0;
  firstUse = (await db.getMeta('firstUse')) || 0;
}
async function saveOrder(id, data, extra) { await db.save('order', id, data, extra); await load(); cloud.touched(); }

let toastTimer;
function toast(text, action, fn) {
  const t = $('#toast'); t.innerHTML = h`<span>${text}</span>${action && h`<button>${action}</button>`}`;
  if (action) $('button', t).onclick = () => { t.classList.remove('on'); fn(); };
  t.classList.add('on'); clearTimeout(toastTimer);
  if (!action) toastTimer = setTimeout(() => t.classList.remove('on'), 3500);
}
function sheet(content) { const d = $('#sheet'); d.innerHTML = content; if (!d.open) d.showModal(); d.scrollTop = 0; return d; }
const closeSheet = () => $('#sheet').open && $('#sheet').close();
function ask(title, text, yes, danger = true) {
  return new Promise((ok) => {
    const d = sheet(h`<h2 id="sheet-title">${title}</h2><p>${text}</p><button class="btn wide ${danger ? 'danger' : 'main'}" value="1">${yes}</button><button class="btn wide" value="0">Cancelar</button>`);
    let r = false;
    d.querySelectorAll('button').forEach((b) => { b.onclick = () => { r = b.value === '1'; d.close(); }; });
    d.addEventListener('close', () => ok(r), { once: true });
  });
}
async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast('Copiado'); } catch { toast('No se ha podido copiar. Mantén pulsado el texto para copiarlo.'); }
}
function download(name, type, text) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

/* ---------- Piezas ---------- */
const typeTags = (o) => [m.hasBakery(o) && h`<span class="tag reposteria">Repostería</span>`, m.hasDeco(o) && h`<span class="tag decoracion">Decoración</span>`];
function orderRow(o, showDate) {
  return h`<a class="order ${o.status === 'cancelado' ? 'off' : ''}" href="#/pedido/${o.id}">
    <time>${showDate ? (o.date ? m.fromISO(o.date).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }) : 'Sin fecha') : o.time || '—'}</time>
    <div><b>${m.title(o)}</b><span class="sub">${o.client}${showDate && o.time ? ` · ${o.time}` : ''}${o.delivery === 'entrega' ? ' · A domicilio' : ''}</span>
    <div class="tags">${typeTags(o)}${o.status !== 'confirmado' && h`<span class="tag">${m.STATUSES[o.status]}</span>`}
    ${m.hasBakery(o) && o.bakery.allergies && o.status !== 'cancelado' && h`<span class="tag alert">Alergias</span>`}${m.owes(o) && h`<span class="tag pay">Faltan ${m.money(m.pending(o))}</span>`}</div></div></a>`;
}
function taskRow({ order, task, index, date }, showDate) {
  return h`<div class="task"><label><input type="checkbox" data-task="${index}" data-order="${order.id}" aria-label="Hecha: ${task.text}"></label>
    <a href="#/pedido/${order.id}">${task.text}<small>${m.title(order)} · ${order.client}${showDate && date ? ` · ${m.relativeDate(date)}` : ''}</small></a></div>`;
}
const returnRow = (o, showDate) => h`<div class="task"><label><input type="checkbox" data-return="${o.id}" aria-label="Material devuelto"></label>
  <a href="#/pedido/${o.id}">Recoger material: ${o.deco.rental}<small>${o.client}${showDate ? ` · ${m.relativeDate(o.deco.pickupDate)}` : ''}${o.deco.pickupTime ? ` · ${o.deco.pickupTime}` : ''}</small></a></div>`;
function dayBlock(date, { always } = {}) {
  const list = orders.filter((o) => o.date === date && o.status !== 'cancelado');
  const tasks = m.openTasks(orders).filter((t) => t.date === date), rets = m.openReturns(orders).filter((o) => o.deco.pickupDate === date);
  if (!always && !list.length && !tasks.length && !rets.length) return '';
  const n = m.loadOn(orders, date).length, full = n > settings.maxPerDay;
  return h`<section><h2 class="day">${m.relativeDate(date)}<small class="${full ? 'full' : ''}">${full ? `Día sobrecargado: ${n} pedidos` : list.length ? `${list.length} ${list.length === 1 ? 'pedido' : 'pedidos'}` : ''}</small></h2>
    ${list.length || tasks.length || rets.length ? h`<div class="list">${list.map((o) => orderRow(o))}${rets.map((o) => returnRow(o))}${tasks.map((t) => taskRow(t))}</div>` : h`<p class="empty box">Nada para este día</p>`}</section>`;
}
const field = (label, name, value, o = {}) => h`<label class="f"><span>${label}${o.hint && h` <em>${o.hint}</em>`}</span>${o.area
  ? h`<textarea name="${name}" class="${o.cls || ''}">${value}</textarea>`
  : h`<input name="${name}" value="${value}" type="${o.type || 'text'}" ${o.mode && h`inputmode="${o.mode}"`} class="${o.cls || ''}" autocomplete="off" ${o.ph && h`placeholder="${o.ph}"`}>`}</label>`;
const radios = (name, opts, value, label) => h`<div class="radio" role="radiogroup" aria-label="${label}">${Object.entries(opts).map(([k, t]) => h`<label><input type="radio" name="${name}" value="${k}" ${k === value && 'checked'}><span>${t}</span></label>`)}</div>`;

/* ---------- Pantallas ---------- */
function welcome() {
  return h`<div class="welcome"><img src="icons/logo.jpg" alt="Decoiluzions"><h2>Tu agenda está lista</h2><p>Apunta el primer pedido o prueba antes con unos de ejemplo. ${cloud.state.enabled && !cloud.state.user ? 'Si ya usabas la agenda en otro móvil, recupera tus datos.' : ''}</p>
    <a class="btn main wide" href="#/nuevo">Crear el primer pedido</a>${cloud.state.enabled && !cloud.state.user && h`<button class="btn wide" data-act="signin">Recuperar mis datos con Google</button>`}
    <button class="btn wide" data-act="samples">Probar con ejemplos</button></div>`;
}
function banners() {
  const s = cloud.state, real = orders.some((o) => !o.sample), out = [];
  if (hasSamples) out.push(h`<div class="note"><b>Estás viendo pedidos de ejemplo</b>No se suben a la nube.<br><button class="btn" data-act="nosamples">Quitar ejemplos</button></div>`);
  if (s.wrongUser) out.push(h`<div class="note bad"><b>Has entrado con otra cuenta</b>Los datos de este móvil son de una cuenta distinta. Entra con la de siempre.<br><a class="btn" href="#/ajustes">Ir a Ajustes</a></div>`);
  else if (real && s.enabled && s.ready && !s.user) out.push(h`<div class="note bad"><b>Tus pedidos no se están copiando</b>Entra con Google para no perderlos si le pasa algo al móvil.<br><button class="btn" data-act="signin">Entrar con Google</button></div>`);
  else if (real && !s.user && Date.now() - Math.max(backupAt, firstUse) > 7 * 86400000) out.push(h`<div class="note"><b>Toca hacer una copia</b>Hace más de una semana que no guardas una.<br><button class="btn" data-act="backup">Guardar copia</button></div>`);
  return out;
}
function agenda() {
  if (!orders.length) return welcome();
  const now = m.today();
  let body;
  if (ui.mode === 'hoy') {
    const late = orders.filter((o) => m.isActive(o) && o.date && o.date < now), lt = m.openTasks(orders).filter((t) => t.date && t.date < now && t.order.date >= now), lr = m.openReturns(orders).filter((o) => o.deco.pickupDate < now);
    const nextDates = [...new Set([...orders.filter((o) => o.status !== 'cancelado').map((o) => o.date), ...m.openTasks(orders).map((t) => t.date)])].filter((d) => d > now).sort().slice(0, 3);
    body = h`${(late.length || lt.length || lr.length) > 0 && h`<section><h2 class="day late">Atrasado</h2><div class="list">${late.map((o) => orderRow(o, true))}${lr.map((o) => returnRow(o, true))}${lt.map((t) => taskRow(t, true))}</div></section>`}
      ${dayBlock(now, { always: true })}${nextDates.map((d) => dayBlock(d))}`;
  } else if (ui.mode === 'semana') {
    const s = m.startOfWeek(ui.date);
    const label = (d) => m.fromISO(d).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
    body = h`<div class="step"><button class="icon" data-act="move" data-n="-7" aria-label="Semana anterior">${icon('back')}</button><h2>${label(s)} – ${label(m.addDays(s, 6))}</h2><button class="icon" data-act="move" data-n="7" aria-label="Semana siguiente">${icon('next')}</button></div>
      ${[0, 1, 2, 3, 4, 5, 6].map((i) => dayBlock(m.addDays(s, i), { always: true }))}`;
  } else {
    body = h`<div class="step"><button class="icon" data-act="month" data-n="-1" aria-label="Mes anterior">${icon('back')}</button><h2>${m.cap(m.monthName(ui.date))}</h2><button class="icon" data-act="month" data-n="1" aria-label="Mes siguiente">${icon('next')}</button></div>
      <div class="cal">${['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((d) => h`<span aria-hidden="true">${d}</span>`)}${m.monthGrid(ui.date).map((d) => {
        const l = orders.filter((o) => o.date === d && o.status !== 'cancelado'), full = m.loadOn(orders, d).length > settings.maxPerDay;
        return h`<button data-act="day" data-d="${d}" aria-pressed="${d === ui.date}" aria-label="${m.longDate(d)}, ${l.length} pedidos${full ? ', sobrecargado' : ''}" class="${d.slice(0, 7) !== ui.date.slice(0, 7) ? 'out' : ''} ${d === now ? 'now' : ''} ${full ? 'full' : ''}">${+d.slice(8)}<div class="dots">${l.slice(0, 4).map((o) => h`<i class="${o.type} ${m.isActive(o) ? '' : 'off'}"></i>`)}</div></button>`;
      })}</div>${dayBlock(ui.date, { always: true })}`;
  }
  return h`${banners()}<div class="seg">${[['hoy', 'Hoy'], ['semana', 'Semana'], ['mes', 'Mes']].map(([k, t]) => h`<button data-act="mode" data-k="${k}" aria-pressed="${ui.mode === k}">${t}</button>`)}</div>${body}${fab()}`;
}
const fab = () => h`<a class="btn main fab" href="#/nuevo${ui.mode !== 'hoy' && location.hash.startsWith('#/agenda') && ui.date >= m.today() ? `?fecha=${ui.date}` : ''}">${icon('plus')}Nuevo pedido</a>`;

const FILTERS = {
  activos: ['Activos', m.isActive], presupuesto: ['Presupuestos', (o) => o.status === 'presupuesto'], cobrar: ['Por cobrar', m.owes],
  entregado: ['Entregados', (o) => o.status === 'entregado'], cancelado: ['Cancelados', (o) => o.status === 'cancelado'], todos: ['Todos', () => true],
};
function listResults() {
  const { plain } = m, q = plain(ui.q), digits = q.replace(/\D/g, '');
  let l = q ? orders.filter((o) => plain([o.client, m.title(o), o.occasion, o.notes, o.deco.place].join(' ')).includes(q) || (digits.length > 2 && o.phone.replace(/\D/g, '').includes(digits))) : orders.filter(FILTERS[ui.filter][1]);
  if (q || ['entregado', 'cancelado', 'todos'].includes(ui.filter)) l = [...l].reverse();
  const due = l.reduce((a, o) => a + (m.owes(o) ? m.pending(o) : 0), 0);
  return h`${!q && ui.filter === 'cobrar' && due > 0 && h`<div class="note"><b>Total por cobrar: ${m.money(due)}</b>De pedidos confirmados y entregados.</div>`}
    ${l.length ? h`<div class="list">${l.map((o) => orderRow(o, true))}</div>` : h`<p class="empty">${q ? 'Ningún pedido coincide con la búsqueda.' : 'No hay pedidos en esta lista.'}</p>`}`;
}
const segList = (now) => h`<div class="seg">${[['pedidos', 'Pedidos'], ['clientes', 'Clientes']].map(([k, t]) => h`<button data-act="go" data-to="#/${k}" aria-pressed="${k === now}">${t}</button>`)}</div>`;
const times = (n) => (n === 0 ? 'Sin pedidos confirmados' : n === 1 ? '1 pedido' : `${n} pedidos`);
function customerResults() {
  const all = m.customers(orders), l = ui.cq.trim().length > 1 ? m.searchCustomers(all, ui.cq) : all;
  return l.length ? h`<div class="list pick" style="margin:0">${l.map((c) => h`<button data-act="go" data-to="#/cliente/${c.id}"><b>${c.name}</b><small>${times(c.done)}${c.orders[0].date ? ` · Último: ${m.shortDate(c.orders[0].date)} de ${c.orders[0].date.slice(0, 4)}` : ''}</small>${(c.allergies || c.owed > 0) && h`<span class="tags">${c.allergies && h`<span class="tag alert">Alergias</span>`}${c.owed > 0 && h`<span class="tag pay">Faltan ${m.money(c.owed)}</span>`}</span>`}</button>`)}</div>`
    : h`<p class="empty">${all.length ? 'Ningún cliente coincide con la búsqueda.' : 'Los clientes aparecerán aquí al guardar sus pedidos.'}</p>`;
}
const clientes = () => h`${segList('clientes')}<input class="search" type="search" data-cq aria-label="Buscar clientes" placeholder="Buscar por nombre o teléfono" value="${ui.cq}"><div id="results">${customerResults()}</div>${fab()}`;
function cliente(id) {
  const c = m.customerOf(orders, id); if (!c) return h`<p class="empty">Este cliente ya no tiene pedidos.</p>`;
  const wa = m.waNumber(c.phone);
  return h`<div class="head"><h2>${c.name}</h2><p class="when">${times(c.done)}${c.owed > 0 ? ` · Faltan ${m.money(c.owed)}` : ''}</p></div>
    ${c.allergies && h`<div class="note bad"><b>Alergias indicadas</b>${c.allergies}</div>`}
    <section class="row"><a class="btn main" href="#/nuevo?cliente=${c.id}">Nuevo pedido</a>${wa && h`<a class="btn" target="_blank" rel="noopener" href="https://wa.me/${wa}">WhatsApp</a><a class="btn" href="tel:+${wa}">Llamar</a>`}</section>
    ${(c.phone || c.address) && h`<section><h3>Contacto</h3><dl class="list">${c.phone && h`<div><dt>Teléfono</dt><dd>${c.phone}</dd></div>`}${c.address && h`<div><dt>Dirección</dt><dd>${c.address}</dd></div>`}</dl></section>`}
    <section><h3>Historial</h3><div class="list">${c.orders.map((o) => orderRow(o, true))}</div></section>`;
}
const pedidos = () => h`${segList('pedidos')}<input class="search" type="search" data-q aria-label="Buscar pedidos" placeholder="Buscar por cliente, pedido o teléfono" value="${ui.q}">
  <div class="chips">${Object.entries(FILTERS).map(([k, [t]]) => h`<button class="chip" data-act="filter" data-k="${k}" aria-pressed="${ui.filter === k}">${t}</button>`)}</div><div id="results">${listResults()}</div>${fab()}`;

function tareas() {
  const now = m.today(), items = [...m.openTasks(orders).map((t) => ({ d: t.date, r: taskRow(t, true) })), ...m.openReturns(orders).map((o) => ({ d: o.deco.pickupDate, r: returnRow(o, true) }))].sort((a, b) => (a.d || '9').localeCompare(b.d || '9'));
  if (!items.length) return h`<p class="empty">No hay tareas pendientes. Aparecen aquí al confirmar un pedido que las tenga.</p>`;
  const g = [['Atrasadas', (d) => d && d < now, 'late'], ['Hoy', (d) => d === now], ['Próximos 7 días', (d) => d > now && d <= m.addDays(now, 7)], ['Más adelante', (d) => d > m.addDays(now, 7)], ['Sin fecha', (d) => !d]];
  return h`${g.map(([t, f, c]) => { const l = items.filter((i) => f(i.d)); return l.length > 0 && h`<section><h2 class="day ${c || ''}">${t}</h2><div class="list">${l.map((i) => i.r)}</div></section>`; })}`;
}

async function pedido(id) {
  const o = find(id); if (!o) return h`<p class="empty">Este pedido ya no existe.</p>`;
  const mine = m.customerOf(orders, id), photos = await db.photosOf(id), wa = m.waNumber(o.phone), rows = (l) => l.filter(([, v]) => v).map(([k, v]) => h`<div><dt>${k}</dt><dd>${v}</dd></div>`);
  const b = rows([['Encargo', o.bakery.what], ['Raciones', o.bakery.servings], ['Sabor', o.bakery.flavor], ['Relleno', o.bakery.filling], ['Texto', o.bakery.text]]);
  const place = o.deco.place, d = rows([['Temática', o.deco.theme], ['Colores', o.deco.colors], ['Lugar', place], ['Montaje', o.deco.setupTime], ['Alquilado', o.deco.rental], ['Recogida', o.deco.pickupDate && `${m.cap(m.longDate(o.deco.pickupDate))}${o.deco.pickupTime ? `, ${o.deco.pickupTime}` : ''}`]]);
  const map = (o.delivery === 'entrega' && o.address) || (m.hasDeco(o) && place);
  return h`<div class="head"><h2>${m.title(o)}</h2><p class="when">${o.date ? `${m.cap(m.longDate(o.date))}${o.time ? `, ${o.time}` : ''}` : 'Sin fecha'}</p><div class="tags">${typeTags(o)}</div></div>
    ${m.hasBakery(o) && o.bakery.allergies && h`<div class="note bad"><b>Alergias</b>${o.bakery.allergies}</div>`}
    <label class="status">Estado<select data-status="${id}">${Object.entries(m.STATUSES).map(([k, t]) => h`<option value="${k}" ${k === o.status && 'selected'}>${t}</option>`)}</select></label>
    <section class="row">${wa ? h`<button class="btn main" data-act="wa" data-id="${id}">WhatsApp</button><a class="btn" href="tel:+${wa}">Llamar</a>` : ''}${o.date && h`<button class="btn" data-act="cal" data-id="${id}">Añadir al calendario</button>`}${o.status !== 'cancelado' && h`<button class="btn" data-act="quote" data-id="${id}">Presupuesto</button>`}</section>
    <section><h3>Cobro</h3><div class="list"><div class="cash"><div><span>Precio</span><b>${m.money(o.price)}</b></div><div><span>Pagado</span><b>${m.money(o.paid)}</b></div><div><span>Falta</span><b class="due">${o.price == null ? '—' : m.money(m.pending(o))}</b></div></div></div>
      ${m.pending(o) > 0 && h`<button class="btn wide" style="margin-top:10px" data-act="paid" data-id="${id}">Marcar todo como pagado</button>`}</section>
    <section><h3>Cliente y entrega</h3><dl class="list">${rows([['Cliente', o.client], ['Teléfono', o.phone], ['Celebración', o.occasion], ['Entrega', o.delivery === 'entrega' ? `A domicilio${o.address ? `\n${o.address}` : ''}` : 'Lo recoge el cliente'], ['Notas', o.notes]])}</dl>
      ${mine && h`<a class="btn wide" style="margin-top:10px" href="#/cliente/${id}">${mine.orders.length > 1 ? `Ver sus ${mine.orders.length} pedidos` : 'Ver cliente'}</a>`}
      ${map && h`<a class="btn wide" style="margin-top:10px" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(map)}">Ver en el mapa</a>`}</section>
    ${m.hasBakery(o) && b.length > 0 && h`<section><h3>Repostería</h3><dl class="list">${b}</dl></section>`}
    ${m.hasDeco(o) && d.length > 0 && h`<section><h3>Decoración</h3><dl class="list">${d}</dl>${o.deco.rental && h`<div class="task ${o.deco.returned ? 'done' : ''}"><label><input type="checkbox" data-return="${id}" ${o.deco.returned && 'checked'} aria-label="Material devuelto"></label><span>Material devuelto</span></div>`}</section>`}
    ${o.tasks.length > 0 && h`<section><h3>Tareas</h3><div class="list">${o.tasks.map((t, i) => ({ t, i })).sort((x, y) => y.t.daysBefore - x.t.daysBefore).map(({ t, i }) => h`<div class="task ${t.done ? 'done' : ''}"><label><input type="checkbox" data-task="${i}" data-order="${id}" ${t.done && 'checked'} aria-label="Hecha: ${t.text}"></label><span>${t.text}<small>${o.date ? m.relativeDate(m.taskDate(o, t)) : ''}</small></span></div>`)}</div></section>`}
    <section><h3>Fotos</h3>${photos.length > 0 && h`<div class="photos">${photos.map((p, i) => h`<button data-act="photo" data-id="${p.id}" aria-label="Ver foto ${i + 1}"><img src="${p.data.src}" alt=""></button>`)}</div>`}
      <label class="btn wide">Añadir fotos<input type="file" accept="image/*" multiple hidden data-photos="${id}"></label></section>
    <section class="row"><button class="btn" data-act="ai" data-id="${id}">Copiar para IA</button><button class="btn" data-act="dup" data-id="${id}">Duplicar</button><button class="btn danger" data-act="del" data-id="${id}">Borrar pedido</button></section>`;
}

const taskFields = (t) => h`<div class="trow"><input name="t-text" value="${t.text}" aria-label="Tarea" placeholder="Tarea"><select name="t-days" aria-label="Cuándo">${[...new Set([0, 1, 2, 3, 4, 5, 7, 10, 14, 21, 30, t.daysBefore])].sort((a, b) => a - b).map((n) => h`<option value="${n}" ${n === t.daysBefore && 'selected'}>${n === 0 ? 'El mismo día' : n === 1 ? '1 día antes' : `${n} días antes`}</option>`)}</select><input type="hidden" name="t-done" value="${t.done ? 1 : ''}"><button type="button" class="icon" data-act="rmtask" aria-label="Quitar tarea">${icon('x')}</button></div>`;
const DRAFT = 'decoiluzions-borrador';
const readDraft = () => { try { return JSON.parse(localStorage.getItem(DRAFT)); } catch { return null; } };
const dropDraft = () => { ui.dirtyForm = false; clearTimeout(draftTimer); localStorage.removeItem(DRAFT); };
let draftTimer, formBase, formNewId;

function form(id, query) {
  const old = id && find(id);
  if (id && !old) return h`<p class="empty">Este pedido ya no existe.</p>`;
  let o = old || m.normalizeOrder({ status: 'confirmado', date: query.get('fecha') || '' });
  const copyOf = !id && query.get('copia') && find(query.get('copia'));
  if (copyOf) o = m.normalizeOrder({ ...copyOf, date: '', status: 'confirmado', paid: 0, deco: { ...copyOf.deco, pickupDate: '', returned: false }, quote: {}, tasks: copyOf.tasks.map((t) => ({ ...t, done: false })) });
  const from = !id && !copyOf && query.get('cliente') && m.customerOf(orders, query.get('cliente'));
  if (from) o = m.normalizeOrder({ ...o, client: from.name, phone: from.phone, address: from.address, bakery: { allergies: from.allergies } });
  formBase = o; formNewId = id || db.newId(); ui.dirtyForm = false;
  const dr = readDraft(); let raw = null;
  if (dr && dr.key === (id || 'nuevo') && !copyOf && !from) { o = { ...m.normalizeOrder(dr.data) }; raw = dr; ui.dirtyForm = true; }
  return h`<form id="form" data-id="${id || ''}" novalidate>
    ${raw && h`<div class="note"><b>Hemos recuperado lo que estabas escribiendo</b><button type="button" class="btn" data-act="dropdraft">Descartarlo</button></div>`}
    ${radios('type', { reposteria: 'Repostería', decoracion: 'Decoración', ambas: 'Las dos' }, o.type, 'Tipo de pedido')}
    <fieldset><legend>Cliente</legend>${field('Nombre', 'client', o.client)}<div id="who">${from && h`${knownNote(from)}`}</div>${field('Teléfono', 'phone', o.phone, { type: 'tel' })}${field('Celebración', 'occasion', o.occasion, { ph: 'Cumpleaños, comunión, boda…' })}</fieldset>
    <fieldset><legend>Fecha y entrega</legend><div class="two">${field('Fecha', 'date', o.date, { type: 'date' })}${field('Hora', 'time', o.time, { type: 'time' })}</div><div id="load"></div>
      ${radios('delivery', { recogida: 'Lo recoge', entrega: 'A domicilio' }, o.delivery, 'Entrega')}<div data-if="entrega">${field('Dirección', 'address', o.address)}</div></fieldset>
    <fieldset data-if="bakery"><legend>Repostería</legend>${field('Encargo', 'b.what', o.bakery.what, { ph: 'Tarta de dos pisos, 24 galletas…' })}<div class="two">${field('Raciones', 'b.servings', o.bakery.servings)}${field('Sabor', 'b.flavor', o.bakery.flavor)}</div>${field('Relleno', 'b.filling', o.bakery.filling)}${field('Texto en la tarta', 'b.text', o.bakery.text)}${field('Alergias o intolerancias', 'b.allergies', o.bakery.allergies, { cls: 'allergy', ph: 'Pregunta siempre' })}</fieldset>
    <fieldset data-if="deco"><legend>Decoración</legend>${field('Temática', 'd.theme', o.deco.theme)}${field('Colores', 'd.colors', o.deco.colors)}${field('Lugar', 'd.place', o.deco.place)}${field('Hora de montaje', 'd.setupTime', o.deco.setupTime, { type: 'time' })}${field('Material alquilado o que deben devolver', 'd.rental', o.deco.rental, { area: true })}<div class="two">${field('Día de recogida', 'd.pickupDate', o.deco.pickupDate, { type: 'date' })}${field('Hora', 'd.pickupTime', o.deco.pickupTime, { type: 'time' })}</div></fieldset>
    <fieldset><legend>Cobro</legend><div class="two">${field('Precio (€)', 'price', raw ? raw.price : m.moneyInput(o.price), { mode: 'decimal' })}${field('Ya pagado (€)', 'paid', raw ? raw.paid : m.moneyInput(o.paid || null), { mode: 'decimal' })}</div></fieldset>
    <fieldset><legend>Tareas previas</legend><div id="tasks">${o.tasks.map(taskFields)}</div><div class="row"><button type="button" class="btn" data-act="addtask">Añadir tarea</button><button type="button" class="btn" data-act="suggest">Usar las habituales</button></div></fieldset>
    <fieldset><legend>Otros datos</legend>${field('Notas', 'notes', o.notes, { area: true })}
      <label class="f"><span>Estado</span><select name="status">${Object.entries(m.STATUSES).map(([k, t]) => h`<option value="${k}" ${k === o.status && 'selected'}>${t}</option>`)}</select></label>
      ${!id && h`<p class="empty box">Podrás añadir fotos en cuanto lo guardes.</p>`}</fieldset>
    <div class="savebar"><button class="btn main wide">Guardar pedido</button></div></form>`;
}
const knownNote = (c) => h`<div class="note"><b>Cliente habitual: ${times(c.done).toLowerCase()}</b>${c.allergies ? `Alergias anotadas otras veces: ${c.allergies}. Confirma que siguen igual.` : 'Sin alergias anotadas. Pregunta por si acaso.'}</div>`;
const others = () => m.customers(orders.filter((o) => o.id !== $('#form').dataset.id));
function suggestCustomers() {
  const f = $('#form'), l = m.searchCustomers(others(), f.elements.client.value).slice(0, 4);
  $('#who').innerHTML = l.length ? h`<div class="list pick" role="group" aria-label="Clientes que coinciden">${l.map((c) => h`<button type="button" data-act="pick" data-id="${c.id}"><b>${c.name}</b><small>${[c.phone, times(c.done)].filter(Boolean).join(' · ')}</small></button>`)}</div>` : '';
}
function readForm() {
  const f = $('#form'), v = (n) => f.elements[n].value.trim();
  const texts = [...f.querySelectorAll('.trow')].map((r) => ({ text: $('[name=t-text]', r).value.trim(), daysBefore: +$('[name=t-days]', r).value, done: !!$('[name=t-done]', r).value }));
  const price = m.parseMoney(v('price')), paid = m.parseMoney(v('paid'));
  return { price, paid, data: { ...formBase, client: v('client'), phone: v('phone'), occasion: v('occasion'), type: f.elements.type.value, status: v('status'), date: v('date'), time: v('time'), delivery: f.elements.delivery.value, address: v('address'), notes: v('notes'), price: Number.isNaN(price) ? null : price, paid: paid || 0,
    bakery: { what: v('b.what'), servings: v('b.servings'), flavor: v('b.flavor'), filling: v('b.filling'), text: v('b.text'), allergies: v('b.allergies') },
    deco: { ...formBase.deco, theme: v('d.theme'), colors: v('d.colors'), place: v('d.place'), setupTime: v('d.setupTime'), rental: v('d.rental'), pickupDate: v('d.pickupDate'), pickupTime: v('d.pickupTime') }, tasks: texts } };
}
function refreshForm() {
  const f = $('#form'); if (!f) return;
  const type = f.elements.type.value, date = f.elements.date.value, id = f.dataset.id;
  const show = { bakery: type !== 'decoracion', deco: type !== 'reposteria', entrega: f.elements.delivery.value === 'entrega' };
  f.querySelectorAll('[data-if]').forEach((e) => { e.hidden = !show[e.dataset.if]; });
  const others = m.isDate(date) ? m.loadOn(orders, date, id) : [], over = others.length + 1 > settings.maxPerDay;
  $('#load').innerHTML = others.length ? h`<div class="note ${over ? 'bad' : ''}"><b>${over ? `Día completo: ya tienes ${others.length} y tu máximo es ${settings.maxPerDay}` : `Ese día ya tienes ${others.length} ${others.length === 1 ? 'pedido' : 'pedidos'}`}</b>${others.map((o) => `${o.time ? `${o.time} ` : ''}${m.title(o)}`).join(' · ')}</div>` : '';
}
function formChanged() {
  ui.dirtyForm = true; refreshForm(); clearTimeout(draftTimer);
  draftTimer = setTimeout(writeDraft, 300);
}
function writeDraft() {
  const f = $('#form'); if (!f || !ui.dirtyForm) return;
  try { localStorage.setItem(DRAFT, JSON.stringify({ key: f.dataset.id || 'nuevo', data: readForm().data, price: f.elements.price.value, paid: f.elements.paid.value })); } catch { /* sin espacio: seguimos sin borrador */ }
}
let saving = false;
async function submitForm() {
  if (saving) return;
  const f = $('#form'), { price, paid, data } = readForm(), bad = [];
  f.querySelectorAll('.err').forEach((e) => e.remove());
  if (!data.client) bad.push(['client', 'Escribe el nombre del cliente']);
  if (!data.date && data.status !== 'presupuesto' && data.status !== 'cancelado') bad.push(['date', 'Elige la fecha']);
  if (Number.isNaN(price)) bad.push(['price', 'Escríbelo así: 45,50']);
  if (Number.isNaN(paid)) bad.push(['paid', 'Escríbelo así: 20']);
  else if (!Number.isNaN(price) && price != null && (paid || 0) > price) bad.push(['paid', 'Es más que el precio']);
  if (data.type !== 'reposteria' && data.deco.pickupDate && data.date && data.deco.pickupDate < data.date) bad.push(['d.pickupDate', 'Es anterior al evento']);
  if (bad.length) {
    for (const [n, t] of bad) f.elements[n].closest('.f').insertAdjacentHTML('beforeend', h`<span class="err">${t}</span>`);
    f.elements[bad[0][0]].focus(); return;
  }
  saving = true;
  try {
    const id = formNewId;
    await saveOrder(id, data, f.dataset.id ? {} : { sample: false }); dropDraft();
    navigator.storage?.persist?.();
    toast('Pedido guardado');
    if (f.dataset.id) history.back(); else location.replace(`#/pedido/${id}`);
  } catch (e) { console.error(e); toast('No se ha podido guardar. Comprueba si queda espacio en el móvil.'); }
  saving = false;
}

function ajustes() {
  const s = cloud.state, at = (t) => new Date(t).toLocaleString('es-ES', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  const c = !s.enabled ? h`<div class="note"><b>Copia en la nube sin activar</b>De momento los pedidos solo están en este móvil. Guarda copias en archivo.</div>`
    : s.user ? h`<div class="note ${s.wrongUser || s.error ? 'bad' : 'ok'}"><b>${s.wrongUser ? 'Esta no es la cuenta de siempre' : s.error ? 'Hay un problema con la copia' : s.dirty ? `${s.dirty} ${s.dirty === 1 ? 'cambio' : 'cambios'} por subir` : 'Todo guardado en la nube'}</b>${s.wrongUser ? 'Sal y entra con la cuenta que usabas antes.' : s.error || (s.lastSync ? `Última copia: ${at(s.lastSync)}` : '')}<br>Cuenta: ${s.user.email}</div><div class="row"><button class="btn" data-act="sync" ${(s.wrongUser || s.busy) && 'disabled'}>${s.busy ? 'Copiando…' : 'Copiar ahora'}</button><button class="btn" data-act="signout">Salir de la cuenta</button></div>`
      : h`<div class="note bad"><b>Entra para proteger tus pedidos</b>Si pierdes el móvil, los recuperarás entrando con la misma cuenta de Google en otro.</div><button class="btn main wide" data-act="signin">Entrar con Google</button>`;
  return h`<section><h3>Copia en la nube</h3>${c}</section>
    <section><h3>Copia en archivo</h3><p style="margin-bottom:12px">Guarda todos los pedidos y fotos en un archivo. Contiene datos de tus clientes: guárdalo en un sitio privado, como tu Drive.${backupAt ? ` Última: ${at(backupAt)}.` : ''}</p>
      <div class="row"><button class="btn" data-act="backup">Guardar copia</button><label class="btn">Restaurar copia<input type="file" accept=".json,.txt,application/json,text/plain" hidden data-restore></label></div></section>
    <section><h3>Pedidos por día</h3><label class="f"><span>Avísame si un día pasa de</span><select data-max>${Array.from({ length: 15 }, (_, i) => i + 1).map((n) => h`<option ${n === settings.maxPerDay && 'selected'} value="${n}">${n} ${n === 1 ? 'pedido' : 'pedidos'}</option>`)}</select></label></section>
    <section><h3>Datos para los presupuestos</h3>${[['Teléfono', 'phone', 'tel'], ['Correo', 'email', 'email'], ['Instagram', 'instagram', 'text']].map(([l, k, t]) => h`<label class="f"><span>${l}</span><input data-biz="${k}" type="${t}" value="${settings[k]}" autocomplete="off"></label>`)}</section>
    <section><h3>Ejemplos</h3>${hasSamples ? h`<button class="btn wide" data-act="nosamples">Quitar pedidos de ejemplo</button>` : h`<button class="btn wide" data-act="samples">Cargar pedidos de ejemplo</button>`}</section>
    <section><h3>Regalo de bienvenida</h3><button class="btn wide" data-act="gift">Volver a ver el regalo</button></section>
    <section><h3>Borrar todo</h3><p style="margin-bottom:12px">Quita los pedidos de este móvil. Lo que ya esté en la nube no se borra.</p><button class="btn danger wide" data-act="wipe">Borrar los datos de este móvil</button></section>`;
}

/* ---------- Navegación ---------- */
const TABS = [['agenda', 'Agenda', 'cal'], ['pedidos', 'Pedidos', 'list'], ['tareas', 'Tareas', 'check'], ['ajustes', 'Ajustes', 'gear']];
const route = () => { const [p, q] = (location.hash.slice(2) || 'agenda').split('?'); const [name, id] = p.split('/'); return { name, id, query: new URLSearchParams(q) }; };
function syncChip() {
  const s = cloud.state;
  const [c, t] = !s.enabled ? ['wait', 'Solo en este móvil'] : !s.ready ? ['', ''] : !s.user || s.wrongUser ? ['bad', 'Sin copia'] : s.error ? ['bad', 'Error al subir'] : s.dirty ? ['wait', `${s.dirty} por subir`] : !s.lastSync ? ['wait', 'Conectando'] : ['ok', 'Todo guardado'];
  return t && h`<button class="sync ${c}" data-act="goset"><i></i>${t}</button>`;
}
function chrome() {
  const { name, id } = route(), at = name === 'clientes' ? 'pedidos' : name, tab = TABS.find((t) => t[0] === at);
  document.body.classList.toggle('no-nav', !tab);
  $('#top').innerHTML = h`<div class="bar">${tab ? (name === 'agenda' ? h`<h1 class="brand">Decoiluzions</h1>` : h`<h1>${name === 'clientes' ? 'Clientes' : tab[1]}</h1>`) : h`<button class="icon" data-act="back" aria-label="Volver">${icon('back')}</button><h1>${{ pedido: 'Pedido', editar: 'Editar pedido', nuevo: 'Nuevo pedido', cliente: 'Cliente' }[name] || ''}</h1>`}
    ${name === 'pedido' && find(id) ? h`<a class="icon" href="#/editar/${id}" aria-label="Editar pedido">${icon('edit')}</a>` : tab && syncChip()}</div>`;
  $('#nav').innerHTML = h`<div>${TABS.map(([k, t, i]) => h`<a href="#/${k}" ${k === at && h`aria-current="page"`}>${icon(i)}${t}</a>`)}</div>`;
}
let seq = 0;
async function render(keepScroll) {
  const r = route(), mine = ++seq, y = scrollY;
  const page = { agenda, pedidos, clientes, tareas, ajustes, cliente: () => cliente(r.id), pedido: () => pedido(r.id), editar: () => form(r.id, r.query), nuevo: () => form('', r.query) }[r.name] || agenda;
  const html = await page(); if (mine !== seq) return;
  chrome(); $('#view').innerHTML = html; refreshForm();
  scrollTo(0, keepScroll ? y : 0);
}
let lastHash = location.hash;
addEventListener('hashchange', async () => {
  closeSheet();
  if (ui.dirtyForm && $('#form')) {
    const target = location.hash; history.pushState(null, '', lastHash);
    writeDraft();
    if (!(await ask('¿Salir sin guardar?', 'Se perderá lo que has escrito en este pedido.', 'Salir sin guardar'))) return;
    dropDraft(); location.replace(target);
    return;
  }
  lastHash = location.hash; render(); $('#view').focus({ preventScroll: true });
});
document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && writeDraft());
let seenDay = m.today();
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && seenDay !== m.today()) { seenDay = ui.date = m.today(); if (!$('#form')) render(); } });

/* ---------- Acciones ---------- */
function waSheet(id, key) {
  const o = find(id); key ||= o.status === 'presupuesto' ? 'presupuesto' : m.owes(o) && o.status === 'entregado' ? 'pago' : 'confirmacion';
  const d = sheet(h`<h2 id="sheet-title">Mensaje para ${o.client}</h2><div class="chips">${Object.entries(m.MESSAGES).map(([k, x]) => h`<button class="chip" data-k="${k}" aria-pressed="${k === key}">${x.label}</button>`)}</div>
    <textarea aria-label="Mensaje">${m.MESSAGES[key].text(o)}</textarea><a class="btn main wide" target="_blank" rel="noopener">Abrir WhatsApp</a><button class="btn wide" data-act="close">Cerrar</button>`);
  d.querySelectorAll('.chip').forEach((b) => { b.onclick = () => waSheet(id, b.dataset.k); });
  const a = $('a', d), set = () => { a.href = `https://wa.me/${m.waNumber(o.phone)}?text=${encodeURIComponent($('textarea', d).value)}`; };
  $('textarea', d).oninput = set; set(); a.onclick = () => setTimeout(closeSheet, 300);
}
function aiSheet(id, key = 'ideas') {
  const o = find(id);
  const d = sheet(h`<h2 id="sheet-title">Copiar para IA</h2><p>Copia el texto y pégalo en el chat de IA que prefieras. No incluye nombre, teléfono, direcciones ni notas; revísalo antes de pegarlo.</p><div class="chips">${Object.entries(m.AI_TASKS).map(([k, x]) => h`<button class="chip" data-k="${k}" aria-pressed="${k === key}">${x.label}</button>`)}</div>
    <textarea aria-label="Texto para IA">${m.aiPrompt(o, key)}</textarea><button class="btn main wide" data-copy>Copiar</button><button class="btn wide" data-act="close">Cerrar</button>`);
  d.querySelectorAll('.chip').forEach((b) => { b.onclick = () => aiSheet(id, b.dataset.k); });
  $('[data-copy]', d).onclick = () => { const t = $('textarea', d).value; closeSheet(); copy(t); };
}
async function quoteSheet(id) {
  const o = find(id);
  if (o.price == null) return toast('Ponle antes un precio al pedido');
  const d = sheet(h`<h2 id="sheet-title">Presupuesto para ${o.client}</h2><div class="two">${field('Señal (€)', 'q-dep', m.moneyInput(o.quote.deposit), { mode: 'decimal', hint: 'opcional' })}${field('Válido hasta', 'q-until', o.quote.validUntil, { type: 'date', hint: 'opcional' })}</div>
    <img class="quote" alt="Vista previa del presupuesto"><button class="btn main wide" data-send disabled>Compartir</button><button class="btn wide" data-act="close">Cerrar</button><p>Incluye el encargo, las alergias y el precio. No incluye tus notas ni las tareas.</p>`);
  const img = $('img', d), send = $('[data-send]', d), dep = $('[name=q-dep]', d), until = $('[name=q-until]', d);
  let file, run = 0, url = '', quote = o.quote;
  const draw = async () => {
    const n = ++run; send.disabled = true; d.querySelectorAll('.err').forEach((e) => e.remove());
    const v = m.parseMoney(dep.value);
    if (Number.isNaN(v) || v > o.price) { dep.closest('.f').insertAdjacentHTML('beforeend', h`<span class="err">${Number.isNaN(v) ? 'Escríbelo así: 20' : 'Es más que el precio'}</span>`); return; }
    const q = { deposit: v || null, validUntil: until.value };
    try {
      const blob = await drawQuote({ ...o, quote: q }, settings); if (n !== run || !img.isConnected) return;
      quote = q; file = new File([blob], `presupuesto-${m.plain(o.client).replace(/[^a-z0-9]+/g, '-') || 'cliente'}.png`, { type: 'image/png' });
      URL.revokeObjectURL(url); img.src = url = URL.createObjectURL(blob); send.disabled = false;
    } catch (e) { console.error(e); toast('No se ha podido crear el presupuesto'); }
  };
  let t; dep.oninput = until.oninput = () => { send.disabled = true; clearTimeout(t); t = setTimeout(draw, 350); };
  d.addEventListener('close', () => { run++; URL.revokeObjectURL(url); }, { once: true });
  send.onclick = async () => {
    // Compartir primero: el navegador exige que sea justo después del toque.
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }); } catch (e) { if (e.name === 'AbortError') return; download(file.name, file.type, file); }
    } else download(file.name, file.type, file);
    const now = find(id); if (now && JSON.stringify(now.quote) !== JSON.stringify(quote)) await saveOrder(id, { ...now, quote });
    closeSheet();
  };
  draw();
}
function calSheet(id) {
  const o = find(id);
  sheet(h`<h2 id="sheet-title">Añadir al calendario</h2><p>El calendario del móvil es quien te avisará. Si luego cambias la fecha del pedido, cámbiala también allí.</p>
    <a class="btn main wide" target="_blank" rel="noopener" href="${m.googleCalendarUrl(o)}">Abrir Google Calendar</a><button class="btn wide" data-act="ics" data-id="${id}">Descargar evento con avisos</button><button class="btn wide" data-act="close">Cerrar</button>
    <p>El evento descargado avisa el día antes${o.time || o.deco.setupTime ? ' y dos horas antes' : ''}. En Google Calendar se usa tu aviso habitual.</p>`);
}
async function shrink(file) {
  const img = await createImageBitmap(file, { imageOrientation: 'from-image' });
  for (const [side, q] of [[1280, .78], [1100, .68], [900, .6], [700, .5]]) {
    const k = Math.min(1, side / Math.max(img.width, img.height)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
    const src = c.toDataURL('image/jpeg', q);
    if (src.length < 450000) { img.close(); return src; }
  }
  throw new Error('Foto demasiado grande');
}
async function addPhotos(orderId, files) {
  let ok = 0, bad = 0; toast('Preparando fotos…');
  for (const f of files) try { await db.save('photo', db.newId(), { src: await shrink(f) }, { orderId, sample: !!find(orderId)?.sample }); ok++; } catch (e) { console.error(e); bad++; }
  await load(); cloud.touched(); render(true);
  toast(bad ? `${bad} ${bad === 1 ? 'foto no se ha podido' : 'fotos no se han podido'} añadir` : ok === 1 ? 'Foto añadida' : 'Fotos añadidas');
}
async function backup() {
  const text = JSON.stringify(await db.exportBackup()), name = `decoiluzions-copia-${m.today()}`;
  // Android permite compartir .txt (a Drive, por ejemplo), pero no .json.
  const file = new File([text], `${name}.txt`, { type: 'text/plain' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); } catch (e) { if (e.name === 'AbortError') return; download(`${name}.json`, 'application/json', text); }
  } else download(`${name}.json`, 'application/json', text);
  await db.setMeta('backupAt', Date.now()); await load(); render(true);
}
async function restore(file) {
  try {
    let json; try { json = JSON.parse(await file.text()); } catch { throw new Error('Este archivo no es una copia de la agenda.'); }
    const r = await db.importBackup(json); await load(); cloud.touched(); render(true);
    toast(`${r.restored} ${r.restored === 1 ? 'pedido recuperado' : 'pedidos recuperados'}${r.kept ? `, ${r.kept} ya estaban` : ''}${r.invalid ? `, ${r.invalid} con errores` : ''}`);
  } catch (e) { toast(e.message); }
}
async function samples() {
  const t = m.today(), S = (days, o) => db.save('order', db.newId(), { date: m.addDays(t, days), ...o }, { sample: true });
  await S(0, { client: 'Lucía Ejemplo', phone: '600000001', type: 'reposteria', status: 'preparacion', time: '17:30', occasion: 'Cumpleaños', price: 6500, paid: 2000, bakery: { what: 'Tarta de unicornio', servings: '15', flavor: 'Vainilla', filling: 'fresa', text: 'Felicidades', allergies: 'Frutos secos' }, tasks: [{ text: 'Decorar la tarta', daysBefore: 0 }] });
  await S(2, { client: 'Marta Ejemplo', phone: '600000002', type: 'ambas', status: 'confirmado', time: '12:00', delivery: 'entrega', address: 'Calle de Ejemplo, 1', occasion: 'Bautizo', price: 24000, paid: 10000, bakery: { what: '40 galletas', servings: '40', flavor: 'Mantequilla' }, deco: ({ theme: 'bosque', colors: 'verde y dorado', place: 'Salón de ejemplo', setupTime: '09:30', rental: 'Arco dorado y 2 cilindros', pickupDate: m.addDays(t, 3), pickupTime: '10:00' }), tasks: m.suggestedTasks('ambas').map((x) => ({ ...x, done: x.daysBefore > 2 })) });
  await S(6, { client: 'Pablo Ejemplo', phone: '600000003', type: 'decoracion', status: 'presupuesto', time: '18:00', occasion: 'Boda', price: 35000, deco: ({ theme: 'jardín', colors: 'blanco y rosa' }) });
  await S(-4, { client: 'Elena Ejemplo', phone: '600000004', type: 'reposteria', status: 'entregado', time: '11:00', price: 3600, paid: 1000, bakery: { what: '24 cupcakes', flavor: 'Chocolate' } });
  await load(); location.hash = '#/agenda'; render();
}
const signIn = async () => {
  try { await cloud.signIn(); } catch (e) {
    console.error(e); if (['auth/popup-closed-by-user', 'auth/cancelled-popup-request'].includes(e.code)) return;
    toast(e.code === 'auth/popup-blocked' ? 'El navegador ha bloqueado la ventana de Google. Permítela y prueba otra vez.' : 'No se ha podido entrar. Comprueba la conexión e inténtalo de nuevo.');
  }
};
const ACT = {
  back: () => (history.length > 1 ? history.back() : (location.hash = '#/agenda')), close: closeSheet, goset: () => { location.hash = '#/ajustes'; },
  mode: (d) => { ui.mode = d.k; ui.date = m.today(); render(); }, day: (d) => { ui.date = d.d; render(true); },
  move: (d) => { ui.date = m.addDays(ui.date, +d.n); render(true); },
  month: (d) => { const x = m.fromISO(ui.date.slice(0, 8) + '01'); x.setMonth(x.getMonth() + +d.n); ui.date = m.toISO(x); render(true); },
  filter: (d) => { ui.filter = d.k; ui.q = ''; render(true); },
  go: (d) => { const swap = ['#/pedidos', '#/clientes'].includes(d.to); swap ? location.replace(d.to) : (location.hash = d.to); },
  pick: (d) => {
    const c = others().find((x) => x.id === d.id), e = $('#form').elements; if (!c) return;
    e.client.value = c.name; if (c.phone) e.phone.value = c.phone; if (c.address) e.address.value = c.address;
    if (c.allergies && !e['b.allergies'].value.trim()) e['b.allergies'].value = c.allergies;
    $('#who').innerHTML = knownNote(c); formChanged();
  },
  quote: (d) => quoteSheet(d.id), wa: (d) => waSheet(d.id), ai: (d) => aiSheet(d.id), cal: (d) => calSheet(d.id),
  ics: (d) => { download('pedido.ics', 'text/calendar', m.ics(find(d.id))); closeSheet(); toast('Abre el archivo descargado para añadirlo'); },
  paid: async (d) => { const o = find(d.id); await saveOrder(o.id, { ...o, paid: o.price }); render(true); toast('Pago anotado', 'Deshacer', async () => { await saveOrder(o.id, { ...find(o.id), paid: o.paid }); render(true); }); setTimeout(() => $('#toast').classList.remove('on'), 6000); },
  dup: (d) => { location.hash = `#/nuevo?copia=${d.id}`; },
  del: async (d) => { const o = find(d.id); if (!(await ask('¿Borrar este pedido?', `Se borrarán también sus fotos. Si ${o.client} lo ha anulado, puedes marcarlo como cancelado y conservarlo.`, 'Borrar pedido'))) return; await db.removeOrder(o.id); await load(); cloud.touched(); toast('Pedido borrado'); location.replace('#/pedidos'); },
  photo: async (d) => { const p = (await db.photosOf(route().id)).find((x) => x.id === d.id); if (!p) return; const s = sheet(h`<h2 id="sheet-title">Foto</h2><img src="${p.data.src}" alt="Foto del pedido"><button class="btn wide" data-act="close">Cerrar</button><button class="btn wide danger" data-rm>Borrar foto</button>`); $('[data-rm]', s).onclick = async () => { await db.removePhoto(p.id); cloud.touched(); closeSheet(); render(true); }; },
  addtask: () => { $('#tasks').insertAdjacentHTML('beforeend', taskFields({ text: '', daysBefore: 1 })); [...document.querySelectorAll('[name=t-text]')].pop().focus(); formChanged(); },
  suggest: () => { const have = [...document.querySelectorAll('[name=t-text]')].map((i) => i.value.trim()); $('#tasks').insertAdjacentHTML('beforeend', put(m.suggestedTasks($('#form').elements.type.value).filter((t) => !have.includes(t.text)).map(taskFields))); formChanged(); },
  rmtask: (d, el) => { el.closest('.trow').remove(); formChanged(); },
  dropdraft: () => { dropDraft(); render(); },
  samples, nosamples: async () => { await db.removeSamples(); await load(); render(); toast('Ejemplos quitados'); },
  gift: async () => { await db.setMeta('giftSeen', false); showGift(); },
  backup, signin: signIn, sync: () => cloud.sync(),
  signout: async () => { if (await ask('¿Salir de la cuenta?', 'Los pedidos seguirán en este móvil, pero dejarán de copiarse a la nube.', 'Salir')) await cloud.signOut(); },
  wipe: async () => {
    const n = cloud.state.enabled && cloud.state.user ? cloud.state.dirty : orders.filter((o) => !o.sample).length;
    if (!(await ask('¿Borrar los datos de este móvil?', n ? `Atención: hay ${n} ${n === 1 ? 'elemento' : 'elementos'} sin copiar a la nube que se perderán. Guarda antes una copia en archivo.` : 'Podrás recuperarlos entrando otra vez con tu cuenta de Google.', 'Borrar'))) return;
    if (cloud.state.user) await cloud.signOut(); dropDraft(); await db.wipe(); await db.setMeta('giftSeen', true); location.hash = '#/agenda'; location.reload();
  },
};
document.addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b && !b.disabled) ACT[b.dataset.act](b.dataset, b); });
document.addEventListener('submit', (e) => { e.preventDefault(); submitForm(); });
document.addEventListener('input', (e) => {
  if (e.target.matches('[data-q]')) { ui.q = e.target.value; $('#results').innerHTML = listResults(); } else if (e.target.matches('[data-cq]')) { ui.cq = e.target.value; $('#results').innerHTML = customerResults(); } else if (e.target.closest('#form')) { if (e.target.name === 'client') suggestCustomers(); formChanged(); }
});
document.addEventListener('change', async (e) => {
  const t = e.target, d = t.dataset;
  if (t.closest('#form')) return formChanged();
  if (d.task != null) { const o = find(d.order); await saveOrder(o.id, { ...o, tasks: o.tasks.map((x, i) => (i === +d.task ? { ...x, done: t.checked } : x)) }); render(true); }
  else if (d.return) { const o = find(d.return); await saveOrder(o.id, { ...o, deco: { ...o.deco, returned: t.checked } }); render(true); }
  else if (d.status) { const o = find(d.status); if (!o.date && ['confirmado', 'preparacion', 'entregado'].includes(t.value)) { toast('Ponle antes una fecha al pedido'); return render(true); } await saveOrder(o.id, { ...o, status: t.value }); render(true); toast(`Estado: ${m.STATUSES[t.value]}`); }
  else if (d.photos) { const l = [...t.files]; t.value = ''; if (l.length) await addPhotos(d.photos, l); }
  else if (d.restore != null) { const f = t.files[0]; t.value = ''; if (f) await restore(f); }
  else if (d.biz) { await db.save('settings', 'settings', { ...settings, [d.biz]: t.value.trim() }); await load(); cloud.touched(); toast('Guardado'); }
  else if (d.max != null) { await db.save('settings', 'settings', { ...settings, maxPerDay: +t.value }); await load(); cloud.touched(); toast('Guardado'); }
});

/* ---------- Arranque ---------- */
let was = '';
cloud.onChange(async (s, changed) => {
  if (changed) await load();
  const key = [s.enabled, s.ready, s.user?.uid, s.wrongUser, s.error, s.dirty, s.busy, s.lastSync].join();
  if (key === was && !changed) return; was = key;
  if ($('#form')) return; // nunca se toca un formulario a medio escribir
  if (changed || ['ajustes', 'agenda'].includes(route().name)) render(true); else chrome();
});
(async () => {
  try {
    await load();
    if (!firstUse) { firstUse = Date.now(); await db.setMeta('firstUse', firstUse); }
    await render();
    if (!(await db.getMeta('giftSeen'))) showGift();
  } catch (e) { console.error(e); $('#view').innerHTML = h`<div class="note bad"><b>No se ha podido abrir la agenda</b>Abre la app en Chrome, fuera del modo incógnito, y comprueba que queda espacio en el móvil.</div>`; return; }
  cloud.start().catch((e) => { console.error(e); cloud.state.ready = true; cloud.state.error = 'No se ha podido conectar con la nube.'; chrome(); });
  if ('serviceWorker' in navigator) {
    const hadOne = !!navigator.serviceWorker.controller; let going = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadOne && !going) { going = true; location.reload(); } });
    const reg = await navigator.serviceWorker.register('sw.js').catch(console.error); if (!reg) return;
    const offer = (w) => toast('Hay una versión nueva', 'Actualizar', () => { writeDraft(); w.postMessage('update'); });
    if (reg.waiting && hadOne) offer(reg.waiting);
    reg.addEventListener('updatefound', () => { const w = reg.installing; w.addEventListener('statechange', () => w.state === 'installed' && navigator.serviceWorker.controller && offer(w)); });
  }
})();
if (globalThis.__TEST_FIREBASE__) globalThis.__cloud = cloud;
