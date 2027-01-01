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

// An empty box over a square of the board.
function over(square, side, name) {
  const file = square.charCodeAt(0) - 97, rank = square[1] - 1;
  const box = document.createElement('div');
  box.className = name;
  box.style.left = `${(side === 'w' ? file : 7 - file) * 12.5}%`;
  box.style.top = `${(side === 'w' ? 7 - rank : rank) * 12.5}%`;
  return box;
}

// Rings spreading from a square. `kind` is right, close, wrong or thinking (which repeats until cleared).
export function ripple(layer, square, kind, side) {
  if (still) return;
  const drop = over(square, side, `drop ${kind}`);
  if (kind === 'right') drop.append(document.createElement('b')); // a wash of tea over the whole board
  const rings = kind === 'right' ? 3 : 1;
  for (let i = 0; i < rings; i++) {
    const ring = document.createElement('i');
    ring.style.animationDelay = `${i * 160}ms`;
    drop.append(ring);
  }
  if (kind !== 'thinking') drop.lastChild.addEventListener('animationend', () => drop.remove());
  layer.append(drop);
}

// Every hair of the brush draws its own arc. They run dry one after the other, which leaves the ragged end of an enso.
const HAIRS = [[78, 5, .9], [82, 7, .95], [87, 8, .97], [92, 8, .96], [97, 7, .93], [101, 5, .88], [104, 2.5, .8], [75, 2.5, .78]];
const ring = share => `<g class="ring" transform="rotate(112)">${HAIRS.map(([r, width, length], i) =>
  `<circle r="${r}" cx="${i % 3 - 1}" stroke-width="${width}" pathLength="1" style="--length:${length * share}"/>`).join('')}</g>`;
const splash = dots => `<g class="splash">${dots.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join('')}</g>`;
// The cross is two strokes of the same brush, each running dry towards its end.
const slash = (name, turn) => `<g class="${name}" transform="rotate(${turn})">${[[-11, 7, .9], [-6, 8, .98], [0, 9, 1], [6, 8, .95], [11, 6, .84], [14, 2.5, .7]].map(([y, width, length], i) =>
  `<path pathLength="1" stroke-width="${width}" style="--length:${length}" d="M${-88 + i % 3 * 4} ${y}Q0 ${y - 9} 90 ${y}"/>`).join('')}</g>`;

// What is brushed over the board, and the sign on the badge that stays on the square.
const MARKS = {
  right: [`${ring(1)}<path class="tick" pathLength="1" d="M-36 4Q-20 16-9 36 8-10 44-38"/>${splash([[-116, -20, 4], [-98, -66, 2.5], [112, 34, 3.5], [90, 78, 2.5], [30, 116, 4], [-52, 108, 3], [66, -100, 3]])}`,
    'M6.8 12.6l3.5 3.6 7-7.8'],
  close: [ring(.62), 'M6.5 13.2q2.7-3.6 5.5-1.2t5.5-1.2'], // an enso left unfinished
  wrong: [`${slash('first', 47)}${slash('second', 133)}${splash([[-84, -30, 3.5], [92, -42, 3], [84, 88, 4], [-94, 80, 3], [18, 92, 2.5]])}`,
    'M8 8l8 8M16 8l-8 8'],
};

// Shows at a glance how good a move was. `kind` is right, close or wrong.
export function mark(layer, square, kind, side) {
  const [drawing, sign] = MARKS[kind];
  const seal = over(square, side, `seal ${kind}`);
  seal.innerHTML = `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="11"/><path d="${sign}"/></svg>`;
  layer.append(seal);
  if (still) return;
  const brushed = document.createElement('div');
  brushed.className = `brushed ${kind}`;
  brushed.innerHTML = `<svg viewBox="-125 -125 250 250">${drawing}</svg>`;
  brushed.addEventListener('animationend', e => { if (e.target === brushed) brushed.remove(); });
  layer.append(brushed);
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
