// The roji: the garden path to the tea house, walked on the way to the shelf.
// Things stand at [metres right of the path, metres ahead] and are drawn in centimetres, upwards from the ground.
import { still } from './effects.js';

const INK = 'stroke="#4a4436" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"';
const HUT = 11.5;                                    // how far the tea house is
const DOOR = { left: 50, top: -106, size: 66 };      // the nijiriguchi, so low that every guest has to bow
const WALK_MS = 3000;

let seed = 1;
const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;

// An uneven round outline: foliage with many bumps, stones with few.
function blob(x, y, rx, ry, bumps, rough) {
  const at = Array.from({ length: bumps }, (_, i) => {
    const a = i / bumps * 2 * Math.PI, r = 1 - random() * rough;
    return [x + Math.cos(a) * rx * r, y + Math.sin(a) * ry * r].map(Math.round);
  });
  const middle = (a, b) => `${(a[0] + b[0]) / 2} ${(a[1] + b[1]) / 2}`;
  return `M${middle(at.at(-1), at[0])}${at.map((p, i) => `Q${p} ${middle(p, at[(i + 1) % bumps])}`).join('')}Z`;
}
const leaves = (x, y, rx, ry, dark, light) => `<path fill="${dark}" d="${blob(x, y, rx, ry, 17, .26)}"/>` +
  [[-.34, -.3], [.3, -.38], [.02, .05]].map(([dx, dy]) => `<path fill="${light}" opacity=".75" d="${blob(x + dx * rx, y + dy * ry, rx * .42, ry * .36, 11, .35)}"/>`).join('');
const rock = (x, r, h) => `<path fill="#a9a89c" ${INK} d="${blob(x, -h * .4, r, h * .7, 8, .2)}"/><path fill="#c9c8bb" d="${blob(x - r * .15, -h * .62, r * .6, h * .3, 7, .25)}"/>`;

function bamboo(height, lean, fill, leaf) {
  let out = '';
  for (let y = 0; y < height; y += 38) out += `<path stroke="${fill}" stroke-width="7" d="M${lean * y / height} ${-y}L${lean * (y + 35) / height} ${-y - 35}"/>`;
  for (let y = height * .35; y < height; y += 30) for (const side of [-1, 1]) {
    const x = lean * y / height, reach = side * (26 + random() * 26), drop = random() * 26;
    out += `<path fill="${leaf}" d="M${x} ${-y}q${reach * .5} ${-9} ${reach} ${drop}q${-reach * .6} ${-drop * .3} ${-reach} ${-drop}z"/>`;
  }
  return out;
}

const LANTERN = `<g fill="#b9b7a8" ${INK}><path d="M-26 0l4-12h44l4 12zM-11-12l2-58h18l2 58zM-24-70l5-11h38l5 11zM-17-81v-27h34v27z"/><path fill="#ffe9a8" d="M-9-85v-18h18v18z"/>
  <path d="M-38-106q20-5 27-22h22q7 17 27 22l-4 5h-68zM-6-128q-4-9 6-17 10 8 6 17z"/></g>`;
const BASIN = `${rock(-34, 30, 26)}${rock(38, 24, 20)}<path fill="#a3a295" ${INK} d="M-30 0q-6-30 2-42h56q8 12 2 42z"/><ellipse cy="-42" rx="28" ry="7" fill="#7fa6a0" ${INK}/><path stroke="#b58f4e" stroke-width="4" d="M-34-50L30-43"/>`;
const WALL = `<path fill="#e9dcb8" d="M-1600 0v-165h3200V0z"/><path fill="#8f9490" d="M-1600-160v-22l20-14h3160l20 14v22z"/><path stroke="#6f7471" stroke-width="3" d="M-1600-161h3200M-1600-182h3200"/>`;

function teaHouse() {
  const { left, top, size } = DOOR;
  const straw = Array.from({ length: 46 }, (_, i) => { const x = -225 + i * 10; return `M${x * .28} -408L${x} -262`; }).join('');
  return `<path fill="#9b998c" ${INK} d="M-206 0l4-16h404l4 16z"/><path fill="#d3b983" ${INK} d="M-196-14v-246h392v246z"/><path fill="#c4a76e" d="M-196-14v-40h392v40z"/>
    <g stroke="#5b4129" stroke-width="9"><path d="M-194-14v-246M194-14v-246M20-14v-246M-196-122h216M20-122h176"/></g>
    <path fill="#fbf3da" stroke="#5b4129" stroke-width="5" d="M-142-214h100v68h-100z"/><path stroke="#7d6440" stroke-width="3" d="M-122-214v68M-102-214v68M-82-214v68M-62-214v68M-142-191h100M-142-169h100"/>
    <path fill="#3b2a1a" opacity=".28" d="M-196-262h392v22h-392z"/>
    <path fill="#a58a55" ${INK} d="M-262-250q70-40 168-172 94-24 188 0 98 132 168 172-262 24-524 0z"/><path fill="none" stroke="#7f673b" stroke-width="2" opacity=".7" d="${straw}"/>
    <path fill="#75603a" d="M-262-250q262 24 524 0l-8 12q-254 24-508 0z"/><path fill="#6b5334" ${INK} d="M-104-418q104-26 208 0l8 16q-112-26-224 0z"/>
    <path fill="#4a3522" d="M${left - 7} ${top - 7}h${size + 14}v${size + 14}h${-size - 14}z"/>
    <g data-door><path fill="#8b6440" stroke="#3b2a1a" stroke-width="2" d="M${left} ${top}h${size}v${size}h${-size}z"/><path stroke="#6a4829" stroke-width="2" d="M${left + 22} ${top}v${size}M${left + 44} ${top}v${size}"/><circle cx="${left + 57}" cy="${top + 34}" r="3" fill="#3b2a1a"/></g>
    <path fill="#aeac9f" ${INK} d="M${left - 12} 0q-4-18 10-22h64q16 4 12 22z"/>`;
}

// [x, z, drawing, flat on the ground?]
function garden() {
  seed = 7;
  const list = [[0, 17, WALL]];
  for (let x = -14; x <= 14; x += 2) list.push([x + random(), 18, leaves(0, -250, 190, 130 + random() * 70, '#a9c08a', '#c3d3a2')]);
  for (let i = 0; i < 16; i++) list.push([(i < 8 ? -7.5 : 2.6) + i % 8 * .65 + random() * .3, 14 + random() * 2, bamboo(470 + random() * 130, random() * 50 - 20, '#8fae6a', '#7fa25c')]);
  for (const [x, z, r] of [[-3.3, 12, 95], [3.4, 12, 100], [-4.6, 9.5, 110], [4.3, 9, 105], [-3.2, 6.2, 62], [3, 6.4, 70], [-2.5, 3.9, 46], [2.5, 3.6, 42]])
    list.push([x, z, leaves(0, -r * .55, r, r * .68, '#6f9150', '#93b168')]);
  list.push([-2.9, 8.2, `<path fill="none" stroke="#6b5238" stroke-width="15" stroke-linecap="round" d="M0 0q16-90-6-170M-4-140q40-40 76-58M-6-160q-40-50-64-64"/>${leaves(-70, -260, 105, 62, '#7ea052', '#a6c272')}${leaves(85, -240, 95, 50, '#88aa58', '#b0ca7c')}${leaves(10, -320, 120, 62, '#8fb05e', '#bad286')}`]);
  list.push([2.5, 7.8, bamboo(430, -46, '#6d9350', '#557d3e')], [2.9, 7.6, bamboo(390, 40, '#7ba05a', '#5f8745')]);
  list.push([-1.75, 7, LANTERN], [1.9, 6.7, BASIN], [-2.2, 5.3, rock(0, 42, 34)], [2.1, 9.6, rock(0, 46, 40)], [-1.9, 9.8, rock(0, 34, 26)]);
  for (let i = 0; i < 26; i++) list.push([(i % 2 ? 1 : -1) * (.9 + random() * 3.6), 1.5 + i * .42, `<path fill="${i % 3 ? '#a9bf6c' : '#8ba855'}" opacity=".55" d="${blob(0, 0, 70, 50, 9, .4)}"/>`, true]);
  // The stepping stones wander a little, and end below the door.
  for (let i = 0; i < 16; i++) {
    const z = 1.3 + i * .63, x = Math.sin(i * 1.05) * .26 * (1 - i / 22) + (z / HUT) ** 3 * .83, r = 25 + random() * 7;
    list.push([x, z, `<path fill="#77776a" d="${blob(1, 7, r + 2, r, 9, .1)}"/><path fill="#bdbcae" ${INK} d="${blob(0, 0, r, r * .9, 9, .14)}"/><path fill="#d2d1c4" d="${blob(-4, -5, r * .6, r * .5, 8, .2)}"/>`, true]);
  }
  list.push([0, HUT, teaHouse()]);
  return list.sort((a, b) => !!b[3] - !!a[3] || b[1] - a[1]);
}

const ease = t => t < .5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2;
const between = (t, from, to) => Math.min(1, Math.max(0, (t - from) / (to - from)));

// Walks to the tea house and in through its door, behind which `arrive` has put the next page. A click or key skips it.
export async function walk(arrive) {
  if (still || document.hidden) return arrive();
  const W = innerWidth, H = innerHeight, far = Math.max(W, H) * .9, things = garden();
  const cover = document.createElement('div');
  cover.className = 'roji';
  cover.setAttribute('aria-hidden', 'true');
  cover.innerHTML = `<svg width="${W}" height="${H}"><defs><linearGradient id="roji-sky" x2="0" y2="1"><stop stop-color="#f5efda"/><stop offset="1" stop-color="#dfe3c0"/></linearGradient><linearGradient id="roji-moss" x2="0" y2="1"><stop stop-color="#b9c78a"/><stop offset=".5" stop-color="#9ab35f"/><stop offset="1" stop-color="#86a04c"/></linearGradient></defs>
    <path fill="url(#roji-sky)" d="M0 0h${W}v${H}H0z"/><path fill="url(#roji-moss)" d="M0 ${H / 2}h${W}v${H / 2}H0z"/>${things.map(([, , drawing]) => `<g>${drawing}</g>`).join('')}</svg>`;
  const groups = [...cover.querySelectorAll('svg > g')], door = cover.querySelector('[data-door]');
  const doorX = (DOOR.left + DOOR.size / 2) / 100, doorY = -(DOOR.top + DOOR.size / 2) / 100;
  const end = HUT - DOOR.size / 100 * far / Math.max(W, H) * .85; // where the doorway fills the screen

  function draw(t) {
    const went = ease(t), z = went * end, bow = ease(between(t, .5, .95));
    const x = doorX * bow, height = 1.5 + (doorY - 1.5) * bow + Math.sin(z * 4.5) * .018 * (1 - bow);
    things.forEach(([thingX, thingZ, , flat], i) => {
      const d = thingZ - z, scale = far / d;
      if (d < .3) { groups[i].style.display = 'none'; return; }
      groups[i].setAttribute('transform', `translate(${W / 2 + (thingX - x) * scale} ${H / 2 + height * scale}) scale(${scale / 100} ${scale / 100 * (flat ? height / d : 1)})`);
    });
    // The door slides aside, and what it uncovers is cut out of the scene.
    const open = ease(between(t, .55, .8)) * DOOR.size, scale = far / (HUT - z) / 100;
    door.setAttribute('transform', `translate(${-open} 0)`);
    const right = W / 2 + (DOOR.left + DOOR.size - x * 100) * scale, top = H / 2 + (height * 100 + DOOR.top) * scale;
    cover.style.clipPath = `path(evenodd, "M0 0H${W}V${H}H0ZM${right} ${top}h${-open * scale}v${DOOR.size * scale}h${open * scale}Z")`;
  }

  draw(0);
  document.body.append(cover);
  let skip;
  const skipped = new Promise(done => { skip = done; });
  cover.onclick = skip;
  addEventListener('keydown', skip);
  // Timers decide when it is over, as frames stop coming in a background tab.
  const pause = ms => Promise.race([skipped, new Promise(done => setTimeout(done, ms))]);
  cover.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 350, easing: 'ease-out' });
  await new Promise(done => setTimeout(done, 350));
  arrive();
  const start = performance.now();
  let frame = requestAnimationFrame(function step(now) {
    draw(Math.min(1, Math.max(0, now - start) / WALK_MS));
    frame = requestAnimationFrame(step);
  });
  await pause(WALK_MS);
  cancelAnimationFrame(frame);
  removeEventListener('keydown', skip);
  cover.style.pointerEvents = 'none';
  cover.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 250, fill: 'forwards' });
  setTimeout(() => cover.remove(), 250);
}
