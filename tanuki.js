// A bowl that is removed turns out to be a tanuki, as the tea kettle does in the tale of Bunbuku Chagama, and runs off.
import { still } from './effects.js';

const FUR = '#8a6442', DARK = '#3d2b1f', LIGHT = '#e6d3b1';
const OUT = 420, RUN = 1350; // when the animal shows itself, and when it makes off

const leg = (x, fill) => `<path class="leg" fill="${fill}" d="M${x - 6} 62h12v19q6 0 6 5h-18z"/>`;
const TAIL = `<g class="part tail"><path fill="${FUR}" d="M16 56Q-8 66-24 48-38 28-22 16-6 10 0 28 4 42 18 42z"/><path fill="${DARK}" d="M-31 29Q-32 18-22 16-11 12-4 20-20 20-31 29zM-25 47Q-31 41-32 35-16 27 1 31L5 38Q-12 36-25 47z"/></g>`;
const HEAD = `<g class="part head"><path fill="${DARK}" d="M76 8q-4-18 6-17 8 2 9 11zM104 4q4-15 13-10 6 6-3 18z"/>
  <path fill="${FUR}" d="M72 20Q74-3 96-3t25 22q-1 23-25 24-23-2-24-23z"/><path fill="${LIGHT}" d="M84 31q2-11 13-11t14 10q-2 12-14 12-12 0-13-11z"/>
  <path fill="${DARK}" d="M78 20q-1-11 8-10 7 2 6 10-7 9-14 0zM101 20q-1-10 7-10 8 1 8 9-7 9-15 1z"/><g class="eyes"><circle cx="86" cy="16" r="5" fill="#fff"/><circle cx="108" cy="16" r="5" fill="#fff"/><g class="look"><circle cx="86" cy="16" r="2.3" fill="#111"/><circle cx="108" cy="16" r="2.3" fill="#111"/></g></g>
  <ellipse cx="98" cy="25" rx="4" ry="2.9" fill="#111"/><ellipse class="mouth" cx="98" cy="34" rx="3" ry="3.5" fill="#6b2a20"/>
  <path class="hat" fill="#7f9f3d" stroke="#55702f" stroke-width="1.5" d="M82-3q12-17 32-9-10 15-32 9zM82-3l-6 4"/></g>`;
const SMOKE = [[20, 30, 20], [50, 12, 24], [82, 28, 20], [30, 62, 18], [70, 64, 19], [50, 42, 26]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join('');

// `slot` holds the bowl. Resolves once the animal is out of sight.
export async function runAway(slot) {
  const bowl = slot.querySelector('svg'), place = bowl.getBoundingClientRect();
  slot.style.visibility = 'hidden';
  if (still || document.hidden) return;
  // It makes for the nearer side of the page.
  const right = place.left + place.width / 2 > innerWidth / 2, way = right ? 1 : -1;
  const far = (right ? innerWidth - place.left : place.right) + place.width;
  // Its clip path needs a name of its own, as the one it is copied from is hidden now.
  const inside = bowl.cloneNode(true);
  inside.querySelector('.steam')?.remove();

  const animal = document.createElement('div');
  animal.className = 'tanuki';
  animal.setAttribute('aria-hidden', 'true');
  animal.style.cssText = `left:${place.left + scrollX}px;top:${place.top + scrollY}px;width:${place.width}px`;
  const facing = right ? '' : 'transform="translate(100) scale(-1 1)"';
  animal.innerHTML = `<svg viewBox="0 -26 100 102"><g class="body"><g ${facing}>${TAIL}<g class="part legs">${leg(40, DARK)}${leg(76, DARK)}</g></g><g class="shell">${inside.innerHTML.replaceAll('bowl-', 'tanuki-').replaceAll('tanuki-shade', 'bowl-shade')}</g>
    <g ${facing}><g class="part legs near">${leg(28, FUR)}${leg(64, FUR)}</g>${HEAD}</g></g><g class="smoke">${SMOKE}</g></svg>`;
  document.body.append(animal);

  const time = 350 + far * 1.5, gait = { duration: 130, iterations: Infinity, direction: 'alternate', easing: 'ease-in-out' };
  const move = (name, frames, options) => animal.querySelectorAll(name).forEach((node, i) => node.animate(frames, typeof options === 'function' ? options(i) : options));
  const turn = a => ({ transform: `rotate(${a}deg)` });
  // Something stirs in the bowl, it goes up in smoke, and there it stands, caught.
  move('.shell', [0, -7, 7, -9, 9, 0].map(turn), { duration: OUT });
  move('.smoke circle', [{ transform: 'scale(.2)', opacity: 0 }, { transform: 'scale(1)', opacity: .95, offset: .3 }, { transform: 'scale(1.5) translateY(-8px)', opacity: 0 }], i => ({ duration: 620, delay: OUT - 130 + i * 18, fill: 'both', easing: 'ease-out' }));
  move('.part', [{ transform: 'scale(0)' }, { transform: 'scale(1.12)', offset: .7 }, { transform: 'none' }], { duration: 260, delay: OUT, fill: 'both' });
  move('.body', [{ transform: 'none' }, { transform: 'translateY(-16px)', offset: .5 }, { transform: 'translateY(-10px)' }], { duration: 260, delay: OUT, fill: 'both' });
  // It looks one way, then the other, blinks, and jumps.
  move('.look', [[0, 0], [-2.4, .12], [-2.4, .42], [2.4, .52], [2.4, 1]].map(([x, offset]) => ({ transform: `translateX(${x}px)`, offset })), { duration: RUN - OUT - 250, delay: OUT + 200, fill: 'both' });
  move('.eyes', [1, .1, 1].map(y => ({ transform: `scaleY(${y})` })), { duration: 140, delay: OUT + 560 });
  animal.firstChild.animate([{ transform: 'none' }, { transform: 'scaleY(.9)', offset: .3 }, { transform: 'translateY(-24px) scaleY(1.06)', offset: .65 }, { transform: 'none' }], { duration: 280, delay: RUN - 280, easing: 'ease-out' });
  // Off it goes. The leaf that worked the magic stays behind.
  animal.animate([{ transform: 'none' }, { transform: `translateX(${way * far}px)` }], { duration: time, delay: RUN, easing: 'cubic-bezier(.4, 0, .9, .8)', fill: 'forwards' });
  move('.body', [{ translate: '0 0' }, { translate: '0 -7px' }], { ...gait, delay: RUN });
  move('.legs:not(.near) .leg', [turn(-34), turn(34)], i => ({ ...gait, delay: RUN - i * 130 }));
  move('.near .leg', [turn(34), turn(-34)], i => ({ ...gait, delay: RUN - i * 130 }));
  move('.tail', [turn(-9), turn(12)], { ...gait, delay: RUN });
  move('.hat', [{ transform: 'none', opacity: 1 }, { transform: 'translate(-70px, -34px) rotate(-150deg)', opacity: 1, offset: .5 }, { transform: 'translate(-130px, 30px) rotate(-320deg)', opacity: 0 }], { duration: 800, delay: RUN, fill: 'forwards', easing: 'ease-out' });
  // The bowls it passes on its shelf jump out of the way.
  for (const other of slot.parentNode.querySelectorAll('.slot')) {
    const r = other.getBoundingClientRect(), gap = (r.left - slot.getBoundingClientRect().left) * way;
    if (Math.abs(r.top - slot.getBoundingClientRect().top) > 4 || gap <= 0) continue;
    other.querySelector('svg').animate([{ transform: 'none' }, { transform: `translateY(-20px) rotate(${way * 9}deg)` }, { transform: 'none' }], { duration: 300, delay: RUN + time * (gap / far) ** .62 - 90, easing: 'ease-out' });
  }
  await new Promise(done => setTimeout(done, RUN + time));
  animal.remove();
}

// Redraws the shelf with `redraw`, and lets the bowls slide to their new places.
export function closeRanks(shelf, redraw) {
  const places = () => new Map([...shelf.querySelectorAll('.slot')].map(slot => [slot.dataset.id, slot]));
  const before = new Map([...places()].map(([id, slot]) => [id, slot.getBoundingClientRect()]));
  redraw();
  if (still) return;
  for (const [id, slot] of places()) {
    const old = before.get(id), now = slot.getBoundingClientRect();
    if (!old) slot.animate([{ transform: 'scale(0)' }, { transform: 'scale(1.1)', offset: .7 }, { transform: 'none' }], { duration: 320 });
    else if (old.left !== now.left || old.top !== now.top) slot.animate([{ transform: `translate(${old.left - now.left}px, ${old.top - now.top}px)` }, { transform: 'none' }], { duration: 420, easing: 'ease-in-out' });
  }
}
