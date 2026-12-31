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
