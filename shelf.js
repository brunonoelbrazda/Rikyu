// The shelf of tea bowls: one for every blunder someone with an account has practised.
import { lang, t } from './i18n.js';

// [glaze, clay showing below it]
const GLAZES = [
  ['#2b2826', '#4a342a'], ['#ece4d2', '#b98d66'], ['#9db7a0', '#7d8f78'], ['#a9512f', '#5e2d1d'],
  ['#3f5c78', '#a88f6d'], ['#c9a66b', '#7c5635'], ['#6d7f58', '#4b3b2c'], ['#d9b8a6', '#a3674f'],
];
// [half the width of the rim, outline below the rim]
const SHAPES = [
  [40, 'M10 24C10 52 26 66 38 69H62C74 66 90 52 90 24Z'],
  [36, 'M14 24C13 47 16 61 27 67Q32 69 38 69H62Q68 69 73 67C84 61 87 47 86 24Z'],
  [45, 'M5 24C9 45 26 63 40 69H60C74 63 91 45 95 24Z'],
];
const RUNS = [
  'M0 0H100V46Q88 38 78 47T56 45T34 50T14 44T0 48Z',
  'M0 0H100V58Q90 62 80 52T60 56T42 48T20 58T0 50Z',
  'M0 0H100V38Q84 46 70 40T44 42T20 37T0 41Z',
];

// The same blunder always gets the same bowl.
function hash(text) {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return (h ^ h >>> 15) >>> 0;
}

function bowl(id, steaming) {
  const h = hash(id);
  const [glaze, clay] = GLAZES[h % GLAZES.length];
  const [rim, body] = SHAPES[(h >>> 4) % SHAPES.length];
  const run = RUNS[(h >>> 8) % RUNS.length];
  const clip = `bowl-${h % GLAZES.length}-${(h >>> 4) % SHAPES.length}-${h}`;
  return `<svg viewBox="0 -26 100 102" aria-hidden="true">
    ${steaming ? '<g class="steam"><path d="M40 8q-6-7 0-14t0-14"/><path d="M58 6q6-7 0-14t0-13"/></g>' : ''}
    <path fill="${clay}" d="M38 67h24l-2 8H40Z"/><path fill="#000" opacity=".3" d="M38 67h24l-2 8H40Z"/>
    <clipPath id="${clip}"><path d="${body}"/></clipPath>
    <g clip-path="url(#${clip})"><path fill="${clay}" d="M0 0h100v80H0z"/><path fill="${glaze}" d="${run}"/><path fill="url(#bowl-shade)" d="M0 0h100v80H0z"/></g>
    <ellipse cx="50" cy="24" rx="${rim}" ry="9" fill="${glaze}"/><ellipse cx="50" cy="24" rx="${rim}" ry="9" fill="#fff" opacity=".16"/>
    <ellipse cx="50" cy="25" rx="${rim - 4}" ry="7" fill="#000" opacity=".45"/>
    <ellipse cx="50" cy="26.4" rx="${rim - 6}" ry="5.4" fill="#86a83f"/><ellipse cx="${46 - h % 5}" cy="25.6" rx="${rim / 2.4}" ry="2.6" fill="#b3cc6a" opacity=".8"/>
  </svg>`;
}

// `items` as returned by loadBlunders. `open` is called with the one that is clicked.
export function renderShelf(root, items, open) {
  const day = new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short' });
  const month = new Intl.DateTimeFormat(lang, { month: 'short', year: 'numeric' });
  const dayAndYear = new Intl.DateTimeFormat(lang, { dateStyle: 'medium' });
  const now = Date.now();
  root.innerHTML = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><linearGradient id="bowl-shade"><stop stop-color="#fff" stop-opacity=".22"/><stop offset=".35" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-opacity=".42"/></linearGradient></svg>`;
  for (const item of items) {
    const { puzzle: p, review } = item;
    const due = review.due <= now, played = new Date(p.game.end * 1000);
    const b = document.createElement('button');
    b.type = 'button';
    b.innerHTML = bowl(p.id, due);
    const label = document.createElement('span'), date = document.createElement('small');
    label.textContent = `${Math.ceil(p.ply / 2)}${p.color === 'w' ? '.' : '…'} ${p.playedSan}`;
    date.textContent = (now - played < 300 * 86_400_000 ? day : month).format(played); // a bare date could be any year
    label.append(date);
    b.append(label);
    const opponent = p.color === 'w' ? ['black', 'blackElo'] : ['white', 'whiteElo'];
    b.title = [t('versus', { name: p.game[opponent[0]], rating: p.game[opponent[1]] }), dayAndYear.format(played)].join(', ') + (due ? `. ${t('due')}` : '');
    b.setAttribute('aria-label', `${label.firstChild.data}, ${b.title}`);
    b.onclick = () => open(item);
    root.append(b);
  }
}
