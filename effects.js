// Quiet board effects: a drop in a tea bowl when you are right, a shiver when you are not.
export const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

export const MOVE_MS = still ? 0 : 320;

const pieceOn = (board, square) => [...board.querySelectorAll('piece')]
  .find(p => p.cgKey === square && !p.classList.contains('fading') && !p.classList.contains('ghost'));

// chessground positions pieces with `transform`, so these only touch other properties.

// Wait for chessground to draw the move, which it does on the next frame.
function animatePiece(board, square, frames, options) {
  if (still) return;
  requestAnimationFrame(() => requestAnimationFrame(() => pieceOn(board, square)?.animate(frames, options)));
}

// The piece is set down on its square.
export function settle(board, square) {
  const size = s => ({ backgroundSize: s, backgroundPosition: 'center' });
  animatePiece(board, square, [size('100%'), size('86%'), size('100%')], { duration: 260, easing: 'ease-out' });
}

export function shake(board, square) {
  const x = px => ({ translate: `${px}px 0` });
  animatePiece(board, square, [0, -5, 4, -3, 2, 0].map(x), { duration: 380, easing: 'ease-out' });
}

// A new position comes into focus like ink settling on paper.
export function washIn(board) {
  if (still) return;
  board.animate([{ opacity: 0, filter: 'blur(8px)' }, { opacity: 1, filter: 'blur(0)' }], { duration: 420, easing: 'ease-out' });
}

// Rings spreading from a square. `kind` is right, close, wrong or thinking (which repeats until cleared).
export function ripple(layer, square, kind, side) {
  if (still) return;
  const file = square.charCodeAt(0) - 97, rank = square[1] - 1;
  const drop = document.createElement('div');
  drop.className = `drop ${kind}`;
  drop.style.left = `${(side === 'w' ? file : 7 - file) * 12.5}%`;
  drop.style.top = `${(side === 'w' ? 7 - rank : rank) * 12.5}%`;
  const rings = kind === 'right' ? 3 : 1;
  for (let i = 0; i < rings; i++) {
    const ring = document.createElement('i');
    ring.style.animationDelay = `${i * 160}ms`;
    drop.append(ring);
  }
  if (kind !== 'thinking') drop.lastChild.addEventListener('animationend', () => drop.remove());
  layer.append(drop);
}

export const clearFx = () => document.getElementById('fx').replaceChildren();

// ---------- from the start page to the board ----------

const crest = color => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 600 60' preserveAspectRatio='none'><path fill='${color}' d='M0 30C75 0 125 0 200 26S330 58 410 34 535 60 600 30V60H0Z'/></svg>`)}")`;
const TINES = Array.from({ length: 13 }, (_, i) => `<path d="M${50 + (i - 6) * 3} 74Q${50 + (i - 6) * 7} 112 ${50 + (i - 6) * 5.6} 158"/>`).join('');
const WHISK = `<svg viewBox="0 0 100 165" aria-hidden="true"><g fill="none" stroke="#ecd9a4" stroke-width="2.6" stroke-linecap="round">${TINES}</g>
  <rect x="31" y="4" width="38" height="72" rx="5" fill="#cfae6b"/><path fill="#fff" opacity=".25" d="M37 6h7v68h-7z"/><path stroke="#9c7a3c" stroke-width="2.5" d="M31 30h38M31 70h38"/><path stroke="#3b3a36" stroke-width="3" d="M29 84q21 7 42 0"/></svg>`;
const wait = ms => new Promise(done => setTimeout(done, ms));

// Covers the page, calls `change`, and uncovers it again. Resolves as soon as the page has changed.
export async function pour(change) {
  if (still) return change();
  const cover = document.createElement('div');
  cover.className = 'pour';
  cover.setAttribute('aria-hidden', 'true');
  cover.innerHTML = `<div class="foam"></div><div class="tea"><i></i><i></i>${WHISK}</div>`;
  const layers = [...cover.querySelectorAll('div')];
  layers[0].style.setProperty('--crest', crest('#b9cf7c'));
  layers[1].style.setProperty('--crest', crest('#7f9f3d'));
  document.body.append(cover);
  const down = '0 calc(100% + 70px)';
  // Timers rather than the animations' own ends, which never come in a background tab.
  layers.forEach((l, i) => l.animate([{ translate: down }, { translate: '0 0' }], { duration: 650, delay: i * 90, easing: 'cubic-bezier(.45, 0, .3, 1)', fill: 'forwards' }));
  await wait(1250);
  change();
  layers.forEach((l, i) => l.animate([{ translate: '0 0' }, { translate: down }], { duration: 750, delay: 60 + (1 - i) * 90, easing: 'cubic-bezier(.5, 0, .6, 1)', fill: 'forwards' }));
  cover.style.pointerEvents = 'none';
  wait(950).then(() => cover.remove());
}

// ---------- clearing the shelf ----------

const twigs = Array.from({ length: 15 }, (_, i) => `<path d="M60 196Q${60 + (i - 7) * 4} 240 ${60 + (i - 7) * 8 - 10} ${300 - Math.abs(i - 7) * 3}"/>`).join('');
const BROOM = `<svg viewBox="0 0 120 310" aria-hidden="true"><path stroke="#c9a65c" stroke-width="9" stroke-linecap="round" d="M60 8V206"/><path stroke="#98763a" stroke-width="2" d="M55 50h10M55 96h10M55 142h10"/>
  <g fill="none" stroke="#7a5a34" stroke-width="5" stroke-linecap="round">${twigs}</g><path stroke="#3b3a36" stroke-width="5" d="M49 204h22M46 216h28"/></svg>`;
const MAPLE = 'M0 10L-2 3-9 5-7 1-13-3-7-4-8-9-3-6 0-14 3-6 8-9 7-4 13-3 7 1 9 5 2 3Z';

// A bamboo broom sweeps everything in `shelf` away. Resolves when it is empty.
export async function sweep(shelf) {
  if (still) return;
  const SWEEP = 1300;
  const broom = document.createElement('div');
  broom.className = 'broom';
  broom.setAttribute('aria-hidden', 'true');
  broom.innerHTML = BROOM;
  const area = shelf.getBoundingClientRect(), top = Math.max(0, area.top), bottom = Math.min(innerHeight, area.bottom);
  broom.style.top = `${(top + bottom) / 2 - 190}px`;
  document.body.append(broom);
  const from = area.left - 150, way = area.width + 190;
  const x = Array.from({ length: 9 }, (_, i) => ({ transform: `translateX(${from + way * i / 8}px) rotate(${i % 2 ? -14 : 12}deg)`, opacity: i === 8 ? 0 : 1, easing: 'ease-in-out' }));
  broom.animate(x, { duration: SWEEP, fill: 'both' });
  for (const thing of shelf.querySelectorAll(':scope > button, :scope > h3')) {
    const r = thing.getBoundingClientRect();
    if (r.bottom < 0 || r.top > innerHeight) continue; // nobody sees it go
    const turn = 50 + Math.random() * 70;
    thing.animate([{ transform: 'none', opacity: 1 }, { transform: `translate(60px, -14px) rotate(${turn * .4}deg)`, opacity: 1, offset: .4 }, { transform: `translate(150px, 46px) rotate(${turn}deg)`, opacity: 0 }],
      { duration: 520, delay: SWEEP * (r.left + r.width / 2 - from - 60) / way, easing: 'ease-out', fill: 'forwards' });
  }
  await wait(SWEEP + 350);
  broom.remove();
}

// Rikyu is said to have swept a garden spotless, then shaken a maple so that a few leaves fell.
export function fallenLeaves(shelf) {
  if (still) return;
  ['#b5482a', '#c9772e', '#a63d2f', '#d09a3a', '#b5482a'].forEach((color, i) => {
    const leaf = document.createElement('div');
    leaf.className = 'leaf';
    leaf.innerHTML = `<svg viewBox="-15 -16 30 32" aria-hidden="true"><path fill="${color}" d="${MAPLE}"/><path stroke="${color}" stroke-width="1.5" d="M0 8v7"/></svg>`;
    leaf.style.left = `${[16, 38, 55, 71, 88][i]}%`;
    leaf.style.top = `calc(var(--row) * ${[1, 2, 1, 3, 2][i]} - var(--plank) - 19px)`;
    shelf.append(leaf);
    const at = (dx, dy, turn) => `translate(${dx}px, ${dy}px) rotate(${turn}deg)`;
    leaf.animate([{ transform: at(-20, -230, -80), opacity: 0 }, { transform: at(26, -165, 20), opacity: 1 }, { transform: at(-22, -95, -50) }, { transform: at(14, -35, 60) }, { transform: at(0, 0, 100 + i * 47) }]
      .map(f => ({ ...f, easing: 'ease-in-out' })), { duration: 2600, delay: i * 260, fill: 'both' });
  });
}
