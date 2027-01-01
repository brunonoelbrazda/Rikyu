// A bowl is served: it comes off the shelf onto a silk cloth, is turned twice as a guest does before drinking,
// and leaning over it shows the next page in the tea. Lengths inside the bowl are hundredths of its width.
import { still } from './effects.js';
import { lookOf } from './shelf.js';

const MS = 3000, FADE = 250;
const RIM = 24, FOOT = 51;      // where the rim is drawn, and how far the foot is below it
const SHELF_TILT = .22, TILT = .42; // how round a circle looks from the shelf, and from the seat; 1 is from right above

const ease = t => t < .5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2;
const between = (t, from, to) => ease(Math.min(1, Math.max(0, (t * MS - from) / (to - from))));
const mix = (a, b, t) => a + (b - a) * t;

function scene(id, W, H, size) {
  const { glaze, clay, rim, body, run } = lookOf(id), side = size * 1.45, reach = Math.max(W, H) * 3;
  const mat = Math.max(size * 1.15, W * .3), heri = size * .11;
  const half = `<path fill="url(#silk)" d="M0 ${-side / 2}h${side / 2}v${side}H0z"/><path fill="none" stroke="#d9b65f" stroke-width="${size * .012}" d="M0 ${-side * .46}h${side * .46}v${side * .92}H0"/>`;
  const foam = [[-9, -6, 15, 9], [10, 5, 12, 7], [3, -14, 8, 4], [-12, 11, 7, 4]].map(([x, y, rx, ry]) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}"/>`).join('');
  return `<svg width="${W}" height="${H}"><defs>
    <pattern id="rush" width="44" height="10" patternUnits="userSpaceOnUse"><path fill="#c3c58c" d="M0 0h44v10H0z"/><path fill="#b3b67a" d="M0 0h44v3H0z"/><path fill="#a9ac70" opacity=".6" d="M0 0h2v10H0z"/></pattern>
    <pattern id="silk" width="${size * .16}" height="${size * .16}" patternUnits="userSpaceOnUse" viewBox="0 0 20 20"><path fill="#65405f" d="M0 0h20v20H0z"/><path fill="none" stroke="#c39a55" stroke-width="1.1" opacity=".7" d="M10 1l9 9-9 9-9-9z"/><circle cx="10" cy="10" r="2" fill="#c39a55" opacity=".8"/></pattern>
    <radialGradient id="room"><stop offset=".45" stop-opacity="0"/><stop offset="1" stop-color="#4a3a12" stop-opacity=".24"/></radialGradient>
    <linearGradient id="turned"><stop stop-color="#fff" stop-opacity=".22"/><stop offset=".35" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-opacity=".42"/></linearGradient>
    <clipPath id="outside"><path d="${body}"/></clipPath><clipPath id="inside"><ellipse data-inner cx="50" cy="${RIM}" rx="${rim - 3}"/></clipPath></defs>
    <g data-room><g data-ground><path fill="url(#rush)" d="M${-reach} ${-reach}h${reach * 2}v${reach * 2}h${-reach * 2}z"/>
      <path fill="#39492f" d="M${-mat - heri} ${-reach}h${heri}v${reach * 2}h${-heri}zM${mat} ${-reach}h${heri}v${reach * 2}h${-heri}z"/>
      <path stroke="#8d9057" stroke-width="2" d="M${-mat - heri / 2} ${-reach}v${reach * 2}M${mat + heri / 2} ${-reach}v${reach * 2}"/>
      <g data-cloth><g transform="scale(-1 1)">${half}</g><g data-flap>${half}<path data-back fill="#3c2338" opacity=".55" d="M0 ${-side / 2}h${side / 2}v${side}H0z"/></g></g>
      <ellipse data-shadow rx="${size * .29}" ry="${size * .29}" fill="#1d1005" opacity=".45"/></g>
      <path fill="url(#room)" d="M0 0h${W}v${H}H0z"/></g>
    <g data-bowl><g data-side><path fill="${clay}" d="M38 67h24l-2 8H40Z"/><path opacity=".3" d="M38 67h24l-2 8H40Z"/><g clip-path="url(#outside)"><path fill="${clay}" d="M0 0h100v80H0z"/>
        <g data-glaze fill="${glaze}">${[0, 200, 400].map(x => `<path d="${run}" transform="translate(${x})"/><path d="${run}" transform="translate(${x + 200}) scale(-1 1)"/>`).join('')}</g><path fill="url(#turned)" d="M0 0h100v80H0z"/></g></g>
      <ellipse data-lip cx="50" cy="${RIM}" rx="${rim}" fill="${glaze}"/><ellipse data-lip cx="50" cy="${RIM}" rx="${rim}" fill="#fff" opacity=".16"/>
      <g clip-path="url(#inside)"><path fill="${glaze}" d="M0-30h100V80H0z"/><path opacity=".45" d="M0-30h100V80H0z"/><g data-tea><circle r="${rim - 6}" fill="#86a83f"/><g data-foam fill="#b3cc6a" opacity=".8">${foam}</g></g></g></g>
    <circle data-ring cx="${W / 2}" cy="${H / 2}" fill="none" stroke="#dbe8b0"/></svg>`;
}

// `from` is the place of the bowl on the shelf. `arrive` changes the page while it is covered. A click or key skips the rest.
export async function serve(id, from, arrive) {
  if (still || document.hidden) return arrive();
  const W = innerWidth, H = innerHeight, size = Math.min(W * .62, H * .5), scale = size / 100;
  const cover = document.createElement('div');
  cover.className = 'served';
  cover.setAttribute('aria-hidden', 'true');
  cover.innerHTML = scene(id, W, H, size);
  const part = name => cover.querySelector(`[data-${name}]`), set = (node, values) => { for (const k in values) node.setAttribute(k, values[k]); };
  const [room, ground, cloth, flap, back, shadow, bowl, side, glaze, inner, tea, foam, ring] =
    ['room', 'ground', 'cloth', 'flap', 'back', 'shadow', 'bowl', 'side', 'glaze', 'inner', 'tea', 'foam', 'ring'].map(part);
  const lips = cover.querySelectorAll('[data-lip]'), rim = +inner.getAttribute('rx') + 3;
  // A bowl that is scrolled out of sight comes up from the edge of the screen.
  const seen = from.bottom > 0 && from.top < H, small = from.width / 100;
  const start = { x: seen ? from.left + from.width / 2 : W / 2, y: seen ? from.top + 50 * small : H + 40 };

  function draw(t) {
    const moved = between(t, 100, 900), lean = between(t, 1750, 2450);
    const tilt = mix(mix(SHELF_TILT, TILT, moved), 1, lean), upright = Math.sqrt(1 - tilt * tilt);
    const floor = H / 2 + FOOT / 2 * scale * upright;
    const turn = 80 * (between(t, 950, 1300) + between(t, 1380, 1730));
    set(room, { opacity: between(t, 0, 350) });
    set(ground, { transform: `translate(${W / 2} ${floor}) scale(1 ${tilt})` });
    const open = mix(-1, 1, between(t, 300, 800));
    set(cloth, { opacity: between(t, 150, 350) });
    set(flap, { transform: `scale(${open} 1)` });
    set(back, { display: open < 0 ? '' : 'none' });
    set(shadow, { opacity: .45 * moved * moved, cx: (1 - moved) * -40, cy: size * .03 });
    const k = mix(small, scale, moved), up = Math.sin(moved * Math.PI) * H * .06;
    const landing = floor - FOOT * scale * upright * (1 - lean * .5);
    set(bowl, { transform: `translate(${mix(start.x, W / 2, moved)} ${mix(start.y, mix(landing, H / 2, lean), moved) - up}) scale(${k * (1 + lean * .18)}) translate(-50 ${-RIM})` });
    set(side, { transform: `translate(0 ${RIM * (1 - upright)}) scale(1 ${upright})` });
    set(glaze, { transform: `translate(${-turn / 180 * Math.PI * rim} 0)` });
    for (const lip of lips) set(lip, { ry: rim * tilt });
    set(inner, { ry: (rim - 3) * tilt });
    set(tea, { transform: `translate(50 ${RIM + 7 * upright}) scale(1 ${tilt})` });
    set(foam, { transform: `rotate(${turn + lean * 25})` });
    // The tea opens like a ripple, and the next page is under it.
    const hole = between(t, 2350, MS) ** 1.5 * (Math.hypot(W, H) / 2 + 20), x = W / 2, y = H / 2;
    set(ring, { r: hole, 'stroke-width': hole && 14 });
    cover.style.clipPath = hole ? `path(evenodd, "M0 0H${W}V${H}H0ZM${x - hole} ${y}a${hole} ${hole} 0 1 0 ${hole * 2} 0a${hole} ${hole} 0 1 0 ${-hole * 2} 0Z")` : '';
  }

  draw(0);
  document.body.append(cover);
  let skip;
  const skipped = new Promise(done => { skip = done; });
  cover.onclick = skip;
  addEventListener('keydown', skip);
  // Timers decide when it is over, as frames stop coming in a background tab.
  const pause = ms => Promise.race([skipped, new Promise(done => setTimeout(done, ms))]);
  const began = performance.now();
  let frame = requestAnimationFrame(function step(now) {
    draw(Math.min(1, Math.max(0, now - began) / MS));
    frame = requestAnimationFrame(step);
  });
  await pause(2300);
  arrive();
  await pause(MS - 2300);
  cancelAnimationFrame(frame);
  removeEventListener('keydown', skip);
  cover.style.pointerEvents = 'none';
  cover.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE, fill: 'forwards' });
  setTimeout(() => cover.remove(), FADE);
}
