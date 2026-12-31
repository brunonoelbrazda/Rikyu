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
