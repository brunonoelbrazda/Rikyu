// The shelf of tea bowls: one for every blunder someone with an account has practised.
import { lang, t } from './i18n.js';
import { siteOf } from './sites.js';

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

export function lookOf(id) {
  const h = hash(id);
  const [glaze, clay] = GLAZES[h % GLAZES.length];
  const [rim, body] = SHAPES[(h >>> 4) % SHAPES.length];
  return { h, glaze, clay, rim, body, run: RUNS[(h >>> 8) % RUNS.length] };
}

function bowl(id, steaming) {
  const { h, glaze, clay, rim, body, run } = lookOf(id);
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

const DAY = 86_400_000;
const played = item => new Date(item.puzzle.game.end * 1000);
export const playerOf = ({ puzzle: p }) => p.color === 'w' ? p.game.white : p.game.black;

// Splits a full shelf by week, month or year: the finest that keeps the tins few. Newest first.
function periods(items) {
  if (items.length <= 10) return [{ items }];
  const month = new Intl.DateTimeFormat(lang, { month: 'short', year: 'numeric' });
  const day = new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short' });
  const week = d => {
    const monday = d.getDate() - (d.getDay() + 6) % 7, at = n => new Date(d.getFullYear(), d.getMonth(), n);
    return day.formatRange(at(monday), at(monday + 6));
  };
  const split = label => {
    const groups = [];
    for (const item of items) {
      const name = label(played(item));
      if (groups.at(-1)?.name !== name) groups.push({ name, items: [] });
      groups.at(-1).items.push(item);
    }
    return groups;
  };
  const few = (groups, most) => groups.length <= Math.min(most, items.length / 3) && groups;
  return few(split(week), 6) || few(split(d => month.format(d)), 24) || split(d => String(d.getFullYear()));
}

// A tin of matcha stands at the start of each period.
const TIN = `<svg viewBox="0 0 100 124" aria-hidden="true"><rect x="14" y="30" width="72" height="92" rx="5" fill="#55702f"/><rect x="11" y="6" width="78" height="30" rx="7" fill="#6d8c3c"/>
  <path fill="#3d5220" d="M11 33h78v4H11z"/><rect x="14" y="52" width="72" height="50" fill="#f3ead2"/><path fill="#c9a66b" d="M14 50h72v2H14zM14 102h72v2H14z"/><rect x="11" y="6" width="78" height="116" rx="7" fill="url(#bowl-shade)"/></svg>`;

// `items` as returned by loadBlunders. `open` is called with the one that is clicked, `remove` also with its place.
export function renderShelf(root, items, open, remove) {
  const day = new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short' });
  const month = new Intl.DateTimeFormat(lang, { month: 'short', year: 'numeric' });
  const dayAndYear = new Intl.DateTimeFormat(lang, { dateStyle: 'medium' });
  const now = Date.now();
  root.innerHTML = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><linearGradient id="bowl-shade"><stop stop-color="#fff" stop-opacity=".22"/><stop offset=".35" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-opacity=".42"/></linearGradient></svg>`;
  for (const { name, items: group } of periods([...items].sort((a, b) => played(b) - played(a)))) {
    if (name) {
      const tin = document.createElement('h3'), text = document.createElement('span');
      tin.innerHTML = TIN;
      text.textContent = name;
      tin.append(text);
      root.append(tin);
    }
    for (const item of group) root.append(slot(item));
  }

  function slot(item) {
    const { puzzle: p, review } = item, site = siteOf(p.game.url).label;
    const due = review.due <= now, date = played(item);
    const place = document.createElement('div'), b = document.createElement('button'), x = document.createElement('button');
    place.className = 'slot';
    place.dataset.id = p.id;
    b.type = x.type = 'button';
    b.className = 'open';
    x.className = 'remove';
    x.textContent = '×';
    x.title = t('remove');
    x.setAttribute('aria-label', `${t('remove')}: ${p.playedSan}, ${dayAndYear.format(date)}`);
    x.onclick = e => remove(item, place, e);
    b.innerHTML = bowl(p.id, due);
    const label = document.createElement('span');
    const move = `${Math.ceil(p.ply / 2)}${p.color === 'w' ? '.' : '…'} ${p.playedSan}`;
    label.append(move, ...[
      (now - date < 300 * DAY ? day : month).format(date), // a bare date could be any year
      playerOf(item),
    ].map(text => Object.assign(document.createElement('small'), { textContent: text })));
    b.append(label);
    const opponent = p.color === 'w' ? ['black', 'blackElo'] : ['white', 'whiteElo'];
    b.title = [`${playerOf(item)} (${site})`, t('versus', { name: p.game[opponent[0]], rating: p.game[opponent[1]] }), dayAndYear.format(date)].join(', ') + (due ? `. ${t('due')}` : '');
    b.setAttribute('aria-label', `${move}, ${b.title}`);
    b.onclick = () => open(item);
    place.append(b, x);
    return place;
  }
}
