// Regalo de bienvenida. Solo se da por visto al pulsar "Empezar": si se cierra antes, vuelve a salir.
import { setMeta } from './db.js';

const BALLOONS = [['#e87ea1', 8, 0], ['#f4cf5d', 26, 1.6], ['#7fa694', 47, .7], ['#d3a33c', 66, 2.3], ['#e87ea1', 84, 1.1], ['#7fa694', 92, 3.1]];

export function showGift() {
  const d = document.getElementById('gift');
  d.innerHTML = `<div class="gift-in">
    <svg class="box" viewBox="0 0 200 190" aria-hidden="true"><path d="M100 58C70 10 28 22 42 48c8 14 40 12 58 10zM100 58c30-48 72-36 58-10-8 14-40 12-58 10z" fill="none" stroke="#d3a33c" stroke-width="11" stroke-linejoin="round"/><rect x="28" y="88" width="144" height="94" rx="10" fill="#f6c3d2"/><rect x="16" y="58" width="168" height="36" rx="9" fill="#e87ea1"/><path d="M88 58h24v124H88z" fill="#d3a33c"/></svg>
    <h2 id="gift-title">Yolanda, los Reyes han dejado algo para ti</h2>
    <button class="btn main wide" data-open>Abrir el regalo</button></div>`;
  if (!d.open) d.showModal();
  d.querySelector('[data-open]').onclick = () => {
    d.innerHTML = `<div class="balloons" aria-hidden="true">${BALLOONS.map(([c, x, t]) => `<svg viewBox="0 0 60 130" style="left:${x}%;animation-delay:${t}s"><path d="M30 72q-8 26 2 56" fill="none" stroke="#b9ae92" stroke-width="1.5"/><path d="M30 2c17 0 27 13 27 30S42 70 30 70 3 49 3 32 13 2 30 2zM25 75l5-7 5 7z" fill="${c}"/><path d="M17 20q4-8 11-9" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".6"/></svg>`).join('')}</div>
      <div class="gift-in"><img src="icons/logo.jpg" alt="Decoiluzions"><h2 id="gift-title" tabindex="-1"><span class="name">Yolanda</span>Para la mejor decoradora del mundo mundial</h2>
      <p>Los Reyes han visto tus tartas y tus globos, y han decidido que te merecías una ayudante que no se olvida de nada.</p><p class="end">¡Felices Reyes! 👑🎈</p>
      <button class="btn main wide" data-start>Empezar</button></div>`;
    d.querySelector('h2').focus();
    d.querySelector('[data-start]').onclick = async () => { await setMeta('giftSeen', true); d.close(); d.innerHTML = ''; };
  };
}
