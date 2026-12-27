// Dibuja el presupuesto como imagen, para compartirla por WhatsApp.
import * as m from './model.js';

const W = 1080, M = 80, INK = '#2c3833', SOFT = '#5f6b65', GOLD = '#80590c', LINE = '#e3d3ab';
let logo;
const loadLogo = () => (logo ||= new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => { logo = null; no(new Error('logo')); }; i.src = 'icons/logo.jpg'; }));

// Parte el texto en líneas que caben, también si hay palabras larguísimas.
export function wrap(measure, text, max) {
  const out = [];
  for (const par of String(text).split('\n')) {
    let line = '';
    for (let word of par.split(/\s+/).filter(Boolean)) {
      while (measure(word) > max) {
        if (line) { out.push(line); line = ''; }
        const ch = [...word]; let n = 1; while (n < ch.length && measure(ch.slice(0, n + 1).join('')) <= max) n++;
        out.push(ch.slice(0, n).join('')); word = ch.slice(n).join('');
      }
      if (line && measure(`${line} ${word}`) > max) { out.push(line); line = word; } else line = line ? `${line} ${word}` : word;
    }
    if (line) out.push(line);
  }
  return out;
}

export function quoteSections(o) {
  const rows = (l) => l.filter(([, v]) => v && v.trim());
  const date = o.date ? `${m.cap(m.longDate(o.date))} de ${o.date.slice(0, 4)}${o.time ? `, ${o.time}` : ''}` : 'Por concretar';
  return [
    ['', rows([['Cliente', o.client], ['Celebración', o.occasion], ['Fecha', date], ['Entrega', o.delivery === 'entrega' ? `A domicilio${o.address ? `: ${o.address}` : ''}` : 'Recogida por el cliente']])],
    m.hasBakery(o) && ['Repostería', rows([['Encargo', o.bakery.what], ['Raciones', o.bakery.servings], ['Sabor', o.bakery.flavor], ['Relleno', o.bakery.filling], ['Texto', o.bakery.text], ['Alergias', o.bakery.allergies]])],
    m.hasDeco(o) && ['Decoración', rows([['Temática', o.deco.theme], ['Colores', o.deco.colors], ['Lugar', o.deco.place], ['Montaje', o.deco.setupTime], ['Material', o.deco.rental]])],
  ].filter((s) => s && s[1].length);
}

function paint(x, o, biz, img) {
  const font = (w, s) => { x.font = `${w} ${s}px Nunito, sans-serif`; };
  const measure = (t) => x.measureText(t).width;
  let y = 56;
  const lw = 306, lh = 340; x.drawImage(img, (W - lw) / 2, y, lw, lh); y += lh + 78;
  x.fillStyle = INK; x.textAlign = 'center'; font(800, 54); x.fillText('Presupuesto', W / 2, y); y += 46;
  font(600, 28); x.fillStyle = SOFT; x.fillText(`${m.longDate(m.today())} de ${m.today().slice(0, 4)}`, W / 2, y); y += 40;
  x.textAlign = 'left';
  for (const [name, rows] of quoteSections(o)) {
    y += 20;
    if (name) { y += 40; font(800, 36); x.fillStyle = GOLD; x.fillText(name, M, y); y += 20; }
    x.fillStyle = LINE; x.fillRect(M, y, W - M * 2, 2); y += 14;
    for (const [k, v] of rows) {
      font(700, 30); const lines = wrap(measure, v, W - M * 2 - 230);
      x.fillStyle = SOFT; x.fillText(k, M, y + 40); x.fillStyle = INK;
      for (const l of lines) { y += 40; x.fillText(l, M + 230, y); }
      y += 14;
    }
  }
  y += 34;
  const pays = [o.quote.deposit && ['Señal para reservar', m.money(o.quote.deposit)], o.paid > 0 && ['Ya pagado', m.money(o.paid)], o.paid > 0 && ['Pendiente', m.money(m.pending(o))]].filter(Boolean);
  const box = 122 + pays.length * 50;
  x.fillStyle = '#fbf2dc'; x.beginPath(); x.roundRect(M, y, W - M * 2, box, 28); x.fill();
  let by = y + 78; x.fillStyle = INK; font(800, 46); x.fillText('Total', M + 40, by); x.textAlign = 'right'; x.fillText(m.money(o.price), W - M - 40, by);
  font(700, 30);
  for (const [k, v] of pays) { by += 50; x.textAlign = 'left'; x.fillText(k, M + 40, by); x.textAlign = 'right'; x.fillText(v, W - M - 40, by); }
  y += box + 54; x.textAlign = 'center'; font(700, 28);
  if (o.quote.validUntil) { x.fillStyle = INK; x.fillText(`Válido hasta el ${m.longDate(o.quote.validUntil)} de ${o.quote.validUntil.slice(0, 4)}`, W / 2, y); y += 46; }
  x.fillStyle = SOFT; font(600, 26);
  for (const l of wrap(measure, [biz.phone, biz.email, biz.instagram].filter(Boolean).join('  ·  '), W - M * 2)) { x.fillText(l, W / 2, y); y += 38; }
  font(600, 22); x.fillText('Este documento no es una factura.', W / 2, y + 6);
  return y + 60;
}

export async function drawQuote(o, biz) {
  const [img] = await Promise.all([loadLogo(), document.fonts.load('700 30px Nunito'), document.fonts.load('800 30px Nunito')]);
  const c = document.createElement('canvas'); c.width = W; c.height = 10;
  const height = Math.ceil(paint(c.getContext('2d'), o, biz, img)); // primera pasada: solo medir
  c.height = height;
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, W, height); paint(x, o, biz, img);
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('imagen'))), 'image/png'));
}
