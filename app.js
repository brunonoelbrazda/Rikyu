import { Chess } from './vendor/chess.js';
import { Chessground } from './vendor/chessground.min.js';
import { Engine } from './engine.js';
import { CONFIG, PHASES, analyseGame, changedOutcome, formatEval, judgeMove, lineMoves, outcome, toMove } from './analysis.js';
import { MOVE_MS, clearFx, ripple, settle, shake, washIn } from './effects.js';
import { recap } from './recap.js';
import { SITES, siteOf } from './sites.js';

const $ = id => document.getElementById(id);
const DAY = 86_400_000;
const INTERVALS = [1, 3, 7, 21, 60]; // days until the next review, by consecutive successes

const store = {
  get(key, fallback) { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } },
  set(key, value) { localStorage.setItem(key, JSON.stringify(value)); },
};
const SETTINGS = 'bt:start';
const gameKey = (account, game) => `bt:game:${account}:${game.uuid}`;

let user = '';        // player name, lower case
let account = '';     // key for saved data: tells the same name on two sites apart
let results = [];     // analysed games of the current scan
let older = [];       // blunders from games saved by earlier scans, for reviews only
let partial = new Map(); // game uuid -> blunders found so far in a game still being analysed
let scanning = false;
let phases = PHASES;  // parts of the game to practise
let reviews = {};     // puzzle id -> {box, due, tries, wins}
let current = null;   // puzzle on the board
let failed = false;   // any wrong try, hint or reveal on the current puzzle
let solved = false;
let token = 0;        // invalidates async work when the puzzle changes
let ground = null;
let timer = 0;        // the next scripted board move, if one is pending
let helper = null;    // engine that judges the user's tries
let seen = new Set(); // puzzles finished in this session

// ---------- scanning ----------

$('cog').onclick = () => {
  const open = $('settings').hidden;
  $('settings').hidden = !open;
  $('cog').setAttribute('aria-expanded', open);
};

$('form').addEventListener('submit', async e => {
  e.preventDefault();
  const name = $('username').value.trim();
  if (!name) return;
  names[site()] = name;
  const settings = { site: site(), names, count: $('count').value, timeClass: $('timeClass').value, age: $('age').value, phase: $('phase').value };
  store.set(SETTINGS, settings);
  $('error').hidden = true;
  show('play');
  try {
    await scan(name, SITES[settings.site], { count: +settings.count, timeClass: settings.timeClass, minDays: +settings.age }, settings.phase);
  } catch (err) {
    $('error').textContent = err.message;
    $('error').hidden = false;
    show('home');
  }
});

function show(view) { document.body.className = view; }

async function scan(name, source, filters, phase) {
  phases = phase === 'all' ? PHASES : [phase];
  results = []; older = []; partial = new Map(); seen = new Set(); reviews = {};
  $('stats').hidden = $('bar').hidden = true;
  scanning = true;
  setStatus('');
  nextPuzzle(); // empty board while we wait

  const games = await source.fetchGames(name, filters);
  if (!games.length) throw new Error('No matching games found. Try other settings.');

  user = name.toLowerCase();
  account = source.accountKey(name);
  reviews = store.get(`bt:reviews:${account}`, {});
  const todo = [];
  for (const game of games) {
    const saved = store.get(gameKey(account, game));
    const known = saved?.v === CONFIG.version ? saved : { v: CONFIG.version, phases: {}, puzzles: [] };
    const missing = phases.filter(k => !known.phases[k]);
    if (missing.length) todo.push({ game, known, missing }); else results.push(known);
  }

  const chosen = new Set(games.map(g => gameKey(account, g)));
  older = Object.keys(localStorage)
    .filter(k => k.startsWith(`bt:game:${account}:`) && !chosen.has(k))
    .map(k => store.get(k)).filter(r => r?.v >= 2).flatMap(r => r.puzzles).filter(wanted); // version 2 blunders are still good to review

  scanning = todo.length > 0;
  nextPuzzle(); // from games analysed earlier, if any

  const started = Date.now();
  let done = 0, engineError = null;
  $('bar').hidden = !todo.length;
  const report = () => {
    $('bar').value = done / todo.length;
    const left = done >= 5 ? ` About ${Math.max(1, Math.round((Date.now() - started) / done * (todo.length - done) / 1000))}s left.` : '';
    setStatus(`Analysed ${done} of ${todo.length} new games, ${puzzles().length} blunders so far.${left}` +
      (current ? ' You can practise while this runs.' : ''));
    if (current) renderQueue();
  };
  const worker = async () => {
    const engine = new Engine();
    try {
      while (todo.length > next) {
        const { game, known, missing } = todo[next++];
        try {
          partial.set(game.uuid, [...known.puzzles]);
          const found = await analyseGame(engine, game, user, missing, p => {
            partial.get(game.uuid).push(p);
            if (!current) nextPuzzle();
            report();
          });
          const r = { v: CONFIG.version, phases: { ...known.phases, ...found.phases }, puzzles: [...known.puzzles, ...found.puzzles] };
          partial.delete(game.uuid);
          results.push(r);
          try { store.set(gameKey(account, game), r); } catch { /* storage full: still usable this session */ }
        } catch (err) {
          partial.delete(game.uuid);
          if (engine.dead) throw err;
          console.warn('Skipped', game.url, err);
        }
        done++;
        report();
      }
    } catch (err) { engineError = err; } finally { engine.quit(); }
  };
  let next = 0;
  if (todo.length) {
    report();
    const n = Math.min(8, todo.length, Math.max(1, (navigator.hardwareConcurrency || 4) - 2));
    await Promise.all(Array.from({ length: n }, worker));
  }
  if (!results.length) throw engineError || new Error('None of the games could be analysed.');

  scanning = false;
  $('bar').hidden = true;
  const missing = games.length - results.length;
  // Quiet when all went well; the board and queue say the rest.
  setStatus(missing ? `${missing} of ${games.length} games could not be analysed${engineError ? `: ${engineError.message}` : ''}.` : '', !!engineError);
  if (!current) nextPuzzle(); else renderQueue();
  renderStats();
}

function setStatus(text, isError = false) {
  $('status').textContent = text;
  $('status').classList.toggle('error', isError);
}

// ---------- choosing puzzles ----------

const OUTCOMES = { 1: 'winning', 0: 'equal', [-1]: 'losing' };

const allBlunders = () => [...results.flatMap(r => r.puzzles), ...[...partial.values()].flat()];
const wanted = p => phases.includes(p.phase) && changedOutcome(p);
const puzzles = () => allBlunders().filter(wanted);

function queue() {
  const now = Date.now();
  const open = puzzles().filter(p => !seen.has(p.id));
  const due = [...open, ...older.filter(p => !seen.has(p.id))].filter(p => reviews[p.id]?.due <= now).sort((a, b) => reviews[a.id].due - reviews[b.id].due);
  // Worst blunders first, but positions where most moves are fine teach less.
  const score = p => p.drop - (p.good.length >= 3 ? 25 : 0);
  const fresh = open.filter(p => !reviews[p.id]).sort((a, b) => score(b) - score(a));
  return { due, fresh };
}

function record(ok) {
  const r = reviews[current.id] ?? { box: 0, tries: 0, wins: 0 };
  r.tries++;
  if (ok) r.wins++;
  r.due = Date.now() + (ok ? INTERVALS[r.box] : 1) * DAY;
  r.box = ok ? Math.min(r.box + 1, INTERVALS.length - 1) : 0;
  reviews[current.id] = r;
  seen.add(current.id);
  store.set(`bt:reviews:${account}`, reviews);
}

function renderQueue() {
  const { due, fresh } = queue();
  const pending = current && !solved ? 1 : 0;
  const n = due.length + fresh.length - (pending && [...due, ...fresh].includes(current) ? 1 : 0);
  $('queue').textContent = `${n} more in the queue` + (due.length ? `, ${due.length} due for review` : '') + '.';
}

// ---------- the board ----------

function nextPuzzle() {
  const { due, fresh } = queue();
  const p = due[0] ?? fresh[0];
  token++;
  later(0, () => {});
  clearFx();
  $('panel').classList.remove('solved');
  if (!p) {
    current = null;
    // Keep whatever position is on the board, but lock it.
    board({ movable: { color: undefined }, drawable: { autoShapes: [] } });
    $('meta').textContent = $('context').textContent = $('queue').textContent = '';
    $('prompt').textContent = scanning ? 'Looking for your blunders…' : 'Nothing to practise right now';
    $('feedback').replaceChildren(el('p', scanning ? 'The next one will appear here as soon as it is found.'
      : !puzzles().length ? `None of these games turned on a blunder${phases.length === 1 ? ` in the ${phases[0]}` : ''}. Well played! Go back to the start to try more games.`
      : 'Come back tomorrow for reviews, or go back to the start and pick more games.'));
    $('actions').replaceChildren();
    // A session just finished is the one moment in the quiz to ask.
    if (!scanning && seen.size) {
      const matcha = $('matcha').cloneNode(true);
      matcha.removeAttribute('id');
      $('feedback').append(matcha);
    }
    $('promo').hidden = true;
    return;
  }
  current = p; failed = solved = false;

  const g = p.game, days = Math.floor((Date.now() / 1000 - g.end) / 86400);
  const ago = days < 1 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
  const mine = p.color === 'w';
  $('meta').textContent = `vs ${mine ? g.black : g.white} (${mine ? g.blackElo : g.whiteElo}), ${g.timeClass}, ${ago}` +
    (reviews[p.id] ? '. Review' : '');
  $('prompt').textContent = `${mine ? 'White' : 'Black'} to move. You went from ${OUTCOMES[outcome(p.bestScore)]} to ${OUTCOMES[outcome(p.playedScore)]} here. What should you have played?`;
  $('context').replaceChildren(recap(p));
  $('feedback').replaceChildren();
  $('promo').hidden = true;
  setActions(['Hint', hint], ['Show answer', () => { failed = true; reveal(null); }]);
  renderQueue();

  // Show the opponent's last move being played, then hand over the board.
  if (p.prevFen) {
    board({ fen: p.prevFen, orientation: mine ? 'white' : 'black', lastMove: undefined, check: false, animation: { enabled: false }, movable: { color: undefined }, ...PLAIN });
    washIn($('board'));
    later(650, () => { showPuzzle(); landing(p.prev[1]); });
  } else { showPuzzle(); washIn($('board')); }
}

const PLAIN = { drawable: { autoShapes: [] }, highlight: { custom: new Map() } };

// Only one scripted move can be pending; anything the user does replaces it.
function later(ms, fn) { clearTimeout(timer); timer = setTimeout(fn, ms); }

// A dragged piece is already on its square; a clicked one still has to slide there.
const slideTime = () => ground.state.stats.dragged ? 0 : MOVE_MS;

function landing(square) { setTimeout(() => settle($('board'), square), MOVE_MS); }

// Shows `uci` played in `fen`, with both squares tinted `tone` ('right', 'close', 'wrong' or none).
function showMove(fen, uci, tone) {
  const after = new Chess(fen);
  after.move(toMove(uci));
  const squares = [uci.slice(0, 2), uci.slice(2, 4)];
  board({
    // chessground marks the king of whoever's turn it is.
    fen: after.fen(), lastMove: squares, turnColor: after.turn() === 'w' ? 'white' : 'black', check: after.inCheck(), movable: { color: undefined },
    ...PLAIN, highlight: { custom: new Map(tone ? squares.map(s => [s, tone]) : []) },
  });
  return after;
}

function board(config) {
  config = { animation: { enabled: true, duration: MOVE_MS }, ...config };
  const base = { draggable: { showGhost: true }, highlight: { check: true } };
  if (!ground) { ground = Chessground($('board'), { ...base, ...config }); return; }
  // Flipping the board redraws it with the old arrows, so remove them first.
  if (config.drawable) ground.setAutoShapes([]);
  ground.set(config);
}

function showPuzzle() {
  const p = current, chess = new Chess(p.fen), dests = new Map();
  for (const m of chess.moves({ verbose: true })) dests.set(m.from, [...(dests.get(m.from) ?? []), m.to]);
  const color = p.color === 'w' ? 'white' : 'black';
  board({
    fen: p.fen, orientation: color, turnColor: color, check: chess.inCheck(),
    lastMove: p.prev ?? undefined, ...PLAIN,
    movable: { free: false, color, dests, showDests: true, events: { after: onMove } },
  });
}

function onMove(from, to) {
  const piece = new Chess(current.fen).get(from);
  if (piece.type === 'p' && (to[1] === '8' || to[1] === '1')) {
    ground.set({ movable: { color: undefined } });
    $('promo').hidden = false;
    $('promo').replaceChildren(...[['Queen', 'q'], ['Rook', 'r'], ['Bishop', 'b'], ['Knight', 'n']].map(([label, c]) =>
      button(label, () => { $('promo').hidden = true; attempt(from + to + c); })));
  } else attempt(from + to);
}

async function attempt(uci) {
  const p = current, t = token;
  const san = new Chess(p.fen).move(toMove(uci)).san;
  const to = uci.slice(2, 4);
  const after = showMove(p.fen, uci);
  const bestScore = formatEval(p.bestScore, p.color);

  if (uci === p.bestPv[0]) return reveal({ uci, text: `${san} is the best move (${bestScore}).` });
  if (p.good.includes(uci)) return reveal({ uci, text: `${san} works (${formatEval(p.alternatives[p.good.indexOf(uci) - 1].score, p.color)}). The engine slightly prefers ${p.bestSan} (${bestScore}).` });

  let verdict;
  if (uci === p.played) verdict = { win: p.playedWin, score: p.playedScore, reply: { pv: p.replyPv }, fen: after.fen() };
  else {
    $('feedback').replaceChildren(el('p', `Checking ${san}…`));
    $('actions').replaceChildren();
    ripple($('fx'), to, 'thinking', p.color);
    try {
      if (!helper || helper.dead) helper = new Engine();
      verdict = await judgeMove(helper, p.fen, uci);
    } catch (err) {
      if (t !== token) return;
      clearFx();
      $('feedback').replaceChildren(el('p', `Could not check that move. ${err.message}`, 'bad'));
      setActions(['Try again', retry], ['Show answer', () => { failed = true; reveal(null); }]);
      return;
    }
    if (t !== token) return;
  }

  const loss = p.bestWin - verdict.win;
  const score = verdict.score ? formatEval(verdict.score, p.color) : 'checkmate';
  if (loss <= CONFIG.okLoss) return reveal({ uci, text: `${san} works (${score}). The engine slightly prefers ${p.bestSan} (${bestScore}).` });

  failed = true;
  const close = loss < 12;
  showMove(p.fen, uci, close ? 'close' : 'wrong');
  clearFx();
  later(slideTime(), () => {
    ripple($('fx'), to, close ? 'close' : 'wrong', p.color);
    if (close) return;
    shake($('board'), to);
    // Then let the opponent answer on the board.
    const reply = verdict.reply?.pv[0];
    if (reply) later(700, () => { showMove(verdict.fen, reply, 'wrong'); landing(reply.slice(2, 4)); });
  });
  const nodes = [el('p', uci === p.played ? `${san} (${score}) is the blunder you played in the game.`
    : close ? `${san} (${score}) is playable, but there is something better.` : `${san} (${score}) is not it.`, close ? 'warn' : 'bad')];
  if (!close && verdict.reply?.pv.length) {
    nodes.push(line('It runs into', lineMoves(verdict.fen, verdict.reply.pv, 5)));
  }
  $('feedback').replaceChildren(...nodes);
  setActions(['Try again', retry, true], ['Show answer', () => reveal(null)]);
}

function retry() { later(0, () => {}); clearFx(); $('feedback').replaceChildren(); showPuzzle(); setActions(['Hint', hint], ['Show answer', () => { failed = true; reveal(null); }]); }

function hint() {
  failed = true;
  board({ drawable: { autoShapes: [{ orig: current.bestPv[0].slice(0, 2), brush: 'green' }] } });
  $('feedback').replaceChildren(el('p', 'Look at the circled piece.'));
}

function reveal(success) {
  const p = current;
  solved = true;
  $('panel').classList.add('solved'); // hides the question
  token++;
  later(0, () => {});
  clearFx();
  record(!failed);
  if (success) celebrate(success.uci);
  else {
    // Back to the position, then play the answer. Either way the right move stays on the board.
    board({ fen: p.fen, lastMove: p.prev ?? undefined, turnColor: p.color === 'w' ? 'white' : 'black', check: new Chess(p.fen).inCheck(), movable: { color: undefined }, ...PLAIN });
    later(MOVE_MS + 100, () => { showMove(p.fen, p.bestPv[0], 'right'); landing(p.bestPv[0].slice(2, 4)); });
  }

  const nodes = [el('p', success ? success.text : `The best move was ${p.bestSan} (${formatEval(p.bestScore, p.color)}).`, success ? 'good' : 'verdict')];
  nodes.push(line(`Best: ${p.bestSan}, ${describe(p.bestScore)}`, lineMoves(p.fen, p.bestPv)));
  if (p.alternatives.length) nodes.push(line('Also correct', p.alternatives.map((a, i) =>
    ({ ...lineMoves(p.fen, [p.good[i + 1]])[0], note: ` (${formatEval(a.score, p.color)})` }))));
  nodes.push(line(`You played: ${p.playedSan}, ${describe(p.playedScore)}`, lineMoves(p.fen, [p.played, ...p.replyPv], 9)));
  if (p.tags.length) nodes.push(el('p', `In the game: ${p.tags.join(', ')}.`));
  const from = siteOf(p.game.url);
  const link = Object.assign(el('a', `Open the game on ${from.label}`),
    { href: from.link(p.game.url, { username: user, color: p.color, ply: p.ply }), target: '_blank', rel: 'noopener' });
  const wrap = el('p', ''); wrap.append(link); nodes.push(wrap);
  $('feedback').replaceChildren(...nodes);
  setActions(['Next position', nextPuzzle, true]);
  renderQueue();
}

function celebrate(uci) {
  showMove(current.fen, uci, 'right');
  const { color } = current;
  later(slideTime(), () => {
    settle($('board'), uci.slice(2, 4));
    ripple($('fx'), uci.slice(2, 4), 'right', color);
  });
}

// ---------- patterns ----------

function renderStats() {
  const all = puzzles();
  const sum = k => results.reduce((n, r) => n + phases.reduce((m, phase) => m + r.phases[phase][k], 0), 0);
  const rows = phases.map(k => [k[0].toUpperCase() + k.slice(1), results.reduce((n, r) => n + r.phases[k].moves, 0), all.filter(p => p.phase === k).length]);
  if (sum('timed')) {
    rows.push(['Under 15% of clock left', sum('low'), all.filter(p => p.low).length]);
    rows.push(['More clock than that', sum('timed') - sum('low'), all.filter(p => p.clock !== null && !p.low).length]);
  }
  const table = document.createElement('table');
  const add = (cells, tag) => { const tr = document.createElement('tr'); tr.append(...cells.map(c => el(tag, String(c)))); table.append(tr); };
  add(['', 'Your moves', 'Blunders', 'Per 100 moves'], 'th');
  for (const [label, moves, n] of rows) add([label, moves, n, moves ? (100 * n / moves).toFixed(1) : '–'], 'td');
  $('stats').replaceChildren(el('summary', 'Where you blunder'), table,
    el('p', `Only blunders that changed the likely result are counted: from winning to equal or losing, or from equal to losing. Beyond 2 pawns either way counts as winning or losing. The first ${CONFIG.skipMoves} moves of each game are skipped.`));
  $('stats').hidden = false;
}

// ---------- small helpers ----------

function el(tag, text, cls) { const n = document.createElement(tag); n.textContent = text; if (cls) n.className = cls; return n; }
function button(label, fn, primary) { const b = el('button', label, primary ? 'primary' : ''); b.type = 'button'; b.onclick = fn; return b; }
function setActions(...list) { $('actions').replaceChildren(...list.map(a => button(...a))); }
// A labelled line of moves. Clicking one shows it being played on the board.
function line(label, moves) {
  const p = el('p', '', 'line');
  p.append(el('small', label));
  for (const { number, san, uci, fen, note = '' } of moves) {
    const move = button(san, () => {
      later(0, () => {});
      clearFx();
      document.querySelector('.move.shown')?.classList.remove('shown');
      move.classList.add('shown');
      showMove(fen, uci);
      landing(uci.slice(2, 4));
    });
    move.className = 'move';
    const group = el('span', number);
    group.append(move, note);
    p.append(group, ' ');
  }
  return p;
}
function describe(score) {
  const side = { 1: 'you are winning', 0: 'roughly equal', [-1]: 'you are losing' }[outcome(score)];
  return `${formatEval(score, current.color)}, ${side}`;
}

const saved = store.get(SETTINGS, {});
// One remembered name per site. Earlier versions only knew chess.com.
const names = saved.names ?? { chesscom: saved.username ?? store.get('bt:settings', {}).username };
const site = () => document.querySelector('[name=site]:checked').value;
function showSite() {
  $('username').value = names[site()] ?? '';
  $('username').placeholder = `${SITES[site()].label} username`;
  $('username').setAttribute('aria-label', $('username').placeholder);
}
$('site').addEventListener('change', () => { $('error').hidden = true; showSite(); });
if (SITES[saved.site]) document.querySelector(`[name=site][value=${saved.site}]`).checked = true;
showSite();
for (const k of ['count', 'timeClass', 'age', 'phase']) if (saved[k] !== undefined) $(k).value = saved[k];
