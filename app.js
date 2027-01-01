import { Chess } from './vendor/chess.js';
import { Chessground } from './vendor/chessground.min.js';
import * as account from './account.js';
import { serve } from './chawan.js';
import { Engine } from './engine.js';
import { CONFIG, PHASES, analyseGame, changedOutcome, formatEval, judgeMove, lineMoves, outcome, playOn, toMove } from './analysis.js';
import { MOVE_MS, clearFx, fallenLeaves, mark, pour, ripple, settle, shake, sweep, washIn } from './effects.js';
import { recap } from './recap.js';
import { LANGUAGES, daysAgo, lang, setLanguage, t, translatePage } from './i18n.js';
import { walk } from './roji.js';
import { playerOf, renderShelf } from './shelf.js';
import { SITES, siteOf } from './sites.js';
import { closeRanks, runAway } from './tanuki.js';

const $ = id => document.getElementById(id);
const DAY = 86_400_000;
const DEEPER = 2; // extra moves to find after the right one, for people with an account
const INTERVALS = [1, 3, 7, 21, 60]; // days until the next review, by consecutive successes

const store = {
  get(key, fallback) { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } },
  set(key, value) { localStorage.setItem(key, JSON.stringify(value)); },
};
const SETTINGS = 'bt:start';
const gameKey = (account, game) => `bt:game:${account}:${game.uuid}`;

let user = '';        // player name, lower case
let player = '';      // key for saved data: tells the same name on two sites apart
let results = [];     // analysed games of the current scan
let older = [];       // saved blunders that are due, from any earlier scan
let partial = new Map(); // game uuid -> blunders found so far in a game still being analysed
let scanning = false;
let phases = PHASES;  // parts of the game to practise
let reviews = {};     // puzzle id -> {box, due, tries, wins}
let current = null;   // puzzle on the board
let asked = null;     // the position to answer: the puzzle, or a later one in its line
let path = [];        // moves played since the puzzle's own position
let failed = false;   // any wrong try, hint or reveal on the current puzzle
let solved = false;
let token = 0;        // invalidates async work when the puzzle changes
let ground = null;
let timer = 0;        // the next scripted board move, if one is pending
let helper = null;    // engine that judges the user's tries
let seen = new Set(); // puzzles finished in this session
let fromShelf = false; // the puzzle was opened from the shelf
let round = [];        // bowls still to come in a review of the shelf
let bowls = [];        // everything on the shelf
let shown = [];        // the bowls that pass the filters
const leaving = new Set(); // ids of bowls that are being removed
let walked = false;    // the path to the tea house is only walked once per visit
let session = 0;       // a scan stops once this has moved on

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
  $('run').disabled = true;
  await accountReady;
  $('run').disabled = false;
  names[site()] = name;
  const settings = { site: site(), names, count: $('count').value, timeClass: $('timeClass').value, age: $('age').value, phase: $('phase').value };
  store.set(SETTINGS, settings);
  $('error').hidden = true;
  const mine = ++session;
  const shown = pour(() => { show('play'); scrollTo(0, 0); ground?.redrawAll(); });
  try {
    await scan(name, SITES[settings.site], { count: +settings.count, timeClass: settings.timeClass, minDays: +settings.age }, settings.phase, shown);
  } catch (err) {
    await shown;
    if (mine !== session) return;
    $('error').textContent = err.message;
    $('error').hidden = false;
    show('home');
  }
});

function show(view) { document.body.className = view; }

// `shown` resolves once the board is on screen, so that nobody misses the first position.
async function scan(name, source, filters, phase, shown) {
  const mine = session, stopped = () => mine !== session;
  phases = phase === 'all' ? PHASES : [phase];
  fromShelf = false;
  results = []; older = []; partial = new Map(); seen = new Set(); reviews = {};
  $('stats').hidden = $('bar').hidden = true;
  scanning = true;
  setStatus('');
  nextPuzzle(); // empty board while we wait

  const games = await source.fetchGames(name, filters);
  await shown;
  if (stopped()) return;
  if (!games.length) throw new Error(t('noGames'));

  user = name.toLowerCase();
  player = source.accountKey(name);
  // Only people with an account have anything saved: their reviews online, and finished analysis in this browser.
  if (account.me.email) {
    const kept = await account.loadReviews(player);
    if (stopped()) return;
    ({ reviews, due: older } = kept);
  }
  const todo = [];
  for (const game of games) {
    const saved = account.me.email ? store.get(gameKey(player, game)) : null;
    const known = saved?.v === CONFIG.version ? saved : { v: CONFIG.version, phases: {}, puzzles: [] };
    const missing = phases.filter(k => !known.phases[k]);
    if (missing.length) todo.push({ game, known, missing }); else results.push(known);
  }

  const chosen = new Set(games.map(g => g.uuid));
  older = older.filter(p => wanted(p) && !chosen.has(p.id.slice(0, p.id.lastIndexOf(':'))));

  scanning = todo.length > 0;
  nextPuzzle(); // from games analysed earlier, if any

  const started = Date.now();
  let done = 0, engineError = null;
  $('bar').hidden = !todo.length;
  const report = () => {
    if (stopped()) return;
    $('bar').value = done / todo.length;
    const text = [t('progress', { done, total: todo.length, n: puzzles().length })];
    if (done >= 5) text.push(t('left', { n: Math.max(1, Math.round((Date.now() - started) / done * (todo.length - done) / 1000)) }));
    if (current) text.push(t('meanwhile'));
    setStatus(text.join(' '));
    if (current) renderQueue();
  };
  const worker = async () => {
    const engine = new Engine();
    try {
      while (todo.length > next && !stopped()) {
        const { game, known, missing } = todo[next++];
        try {
          partial.set(game.uuid, [...known.puzzles]);
          const found = await analyseGame(engine, game, user, missing, p => {
            if (stopped()) return;
            partial.get(game.uuid).push(p);
            if (!current) nextPuzzle();
            report();
          });
          if (stopped()) return;
          const r = { v: CONFIG.version, phases: { ...known.phases, ...found.phases }, puzzles: [...known.puzzles, ...found.puzzles] };
          partial.delete(game.uuid);
          results.push(r);
          if (account.me.email) try { store.set(gameKey(player, game), r); } catch { /* storage full: still usable this session */ }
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
  if (stopped()) return;
  if (!results.length) throw engineError || new Error(t('noneAnalysed'));

  scanning = false;
  $('bar').hidden = true;
  const missing = games.length - results.length;
  // Quiet when all went well; the board and queue say the rest.
  setStatus(missing ? `${t('someFailed', { n: missing, total: games.length })} ${engineError?.message ?? ''}` : '', !!engineError);
  if (!current) nextPuzzle(); else renderQueue();
  renderStats();
}

function setStatus(text, isError = false) {
  $('status').textContent = text;
  $('status').classList.toggle('error', isError);
}

// ---------- choosing puzzles ----------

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
  const r = reviews[current.id] ?? { box: 0, due: 0, tries: 0, wins: 0 };
  r.tries++;
  if (ok) r.wins++;
  // Solving it early, from the shelf, does not push the next review further away.
  if (!ok || r.due <= Date.now()) {
    r.due = Date.now() + (ok ? INTERVALS[r.box] : 1) * DAY;
    r.box = ok ? Math.min(r.box + 1, INTERVALS.length - 1) : 0;
  }
  reviews[current.id] = r;
  seen.add(current.id);
  if (!account.me.email) return;
  account.save({ account: player, puzzle: current, review: { ...r }, practised: Date.now() }).catch(err => {
    console.warn(err);
    if (!scanning) setStatus(t('saveFailed'), true);
  });
}

function renderQueue() {
  if (fromShelf) { $('queue').textContent = round.length ? t('queue', { n: round.length }) : ''; return; }
  const { due, fresh } = queue();
  const pending = current && !solved ? 1 : 0;
  const n = due.length + fresh.length - (pending && [...due, ...fresh].includes(current) ? 1 : 0);
  $('queue').textContent = t(due.length ? 'queueDue' : 'queue', { n, due: due.length });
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
    $('prompt').textContent = t(scanning ? 'looking' : 'nothing');
    $('feedback').replaceChildren(el('p', scanning ? t('lookingMore')
      : !puzzles().length ? phases.length === 1 ? t('noBlundersPart', { part: t(phases[0]) }) : t('noBlunders')
      : t(account.me.email ? 'comeBack' : 'doneFree')));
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
  load(p);
}

function load(p) {
  current = asked = p; failed = solved = false;
  path = [];

  const g = p.game, days = Math.floor((Date.now() / 1000 - g.end) / 86400);
  const mine = p.color === 'w';
  // A bowl may come from anyone's games.
  const whose = fromShelf ? [playerOf({ puzzle: p })] : [];
  $('meta').textContent = [...whose, t('versus', { name: mine ? g.black : g.white, rating: mine ? g.blackElo : g.whiteElo }), t(g.timeClass), daysAgo(Math.max(0, days))].join(', ') +
    (reviews[p.id] ? `. ${t('review')}` : '');
  $('prompt').textContent = [t(mine ? 'whiteMove' : 'blackMove'),
    t(outcome(p.bestScore) < 1 ? 'equalLose' : outcome(p.playedScore) < 0 ? 'winLose' : 'winEqual'), t('question')].join(' ');
  $('context').replaceChildren(recap(p));
  $('feedback').replaceChildren();
  $('promo').hidden = true;
  ask();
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
  const p = asked, chess = new Chess(p.fen), dests = new Map();
  for (const m of chess.moves({ verbose: true })) dests.set(m.from, [...(dests.get(m.from) ?? []), m.to]);
  const color = p.color === 'w' ? 'white' : 'black';
  board({
    fen: p.fen, orientation: color, turnColor: color, check: chess.inCheck(),
    lastMove: p.prev ?? undefined, ...PLAIN,
    movable: { free: false, color, dests, showDests: true, events: { after: onMove } },
  });
}

function onMove(from, to) {
  const piece = new Chess(asked.fen).get(from);
  if (piece.type === 'p' && (to[1] === '8' || to[1] === '1')) {
    ground.set({ movable: { color: undefined } });
    $('promo').hidden = false;
    $('promo').replaceChildren(...[['queen', 'q'], ['rook', 'r'], ['bishop', 'b'], ['knight', 'n']].map(([label, c]) =>
      button(t(label), () => { $('promo').hidden = true; attempt(from + to + c); })));
  } else attempt(from + to);
}

async function attempt(uci) {
  const p = asked, turn = token;
  const san = new Chess(p.fen).move(toMove(uci)).san;
  const to = uci.slice(2, 4);
  const after = showMove(p.fen, uci);
  const bestScore = formatEval(p.bestScore, p.color);

  if (uci === p.bestPv[0]) return found({ uci, text: t('isBest', { san, score: bestScore }) });
  if (p.good.includes(uci)) return found({ uci, text: t('works', { san, score: formatEval(p.alternatives[p.good.indexOf(uci) - 1].score, p.color), best: p.bestSan, bestScore }) });

  let verdict;
  if (uci === p.played) verdict = { win: p.playedWin, score: p.playedScore, reply: { pv: p.replyPv }, fen: after.fen() };
  else {
    $('feedback').replaceChildren(el('p', t('checking', { san })));
    $('actions').replaceChildren();
    ripple($('fx'), to, 'thinking', p.color);
    try {
      if (!helper || helper.dead) helper = new Engine();
      verdict = await judgeMove(helper, p.fen, uci);
    } catch (err) {
      if (turn !== token) return;
      clearFx();
      $('feedback').replaceChildren(el('p', `${t('checkFailed')} ${err.message}`, 'verdict'));
      setActions([t('retry'), retry], [t('show'), () => { failed = true; reveal(null); }]);
      return;
    }
    if (turn !== token) return;
  }

  const loss = p.bestWin - verdict.win;
  const score = verdict.score ? formatEval(verdict.score, p.color) : t('checkmate');
  if (loss <= CONFIG.okLoss) return found({ uci, text: t('works', { san, score, best: p.bestSan, bestScore }) });

  failed = true;
  const close = loss < 12;
  showMove(p.fen, uci, close ? 'close' : 'wrong');
  clearFx();
  later(slideTime(), () => {
    ripple($('fx'), to, close ? 'close' : 'wrong', p.color);
    mark($('fx'), to, close ? 'close' : 'wrong', p.color);
    if (close) return;
    shake($('board'), to);
    // Then let the opponent answer on the board.
    const reply = verdict.reply?.pv[0];
    if (reply) later(1400, () => {
      if (reply.slice(2, 4) === to) clearFx(); // the piece with the badge is taken
      showMove(verdict.fen, reply, 'wrong');
      landing(reply.slice(2, 4));
    });
  });
  const nodes = [el('p', t(uci === p.played ? 'isBlunder' : close ? 'isClose' : 'isWrong', { san, score }), close ? 'warn' : 'bad')];
  if (!close && verdict.reply?.pv.length) {
    nodes.push(line(t('runsInto'), lineMoves(verdict.fen, verdict.reply.pv, 5)));
  }
  $('feedback').replaceChildren(...nodes);
  setActions([t('retry'), retry, true], [t('show'), () => reveal(null)]);
}

function retry() { later(0, () => {}); clearFx(); $('feedback').replaceChildren(); showPuzzle(); ask(); }

function hint() {
  failed = true;
  board({ drawable: { autoShapes: [{ orig: asked.bestPv[0].slice(0, 2), brush: 'green' }] } });
  $('feedback').replaceChildren(el('p', t('circled')));
}

// The blunder itself decides when it comes back; the moves after it are extra.
function settleReview() {
  if (solved) return;
  solved = true;
  record(!failed);
}

// A right move. People with an account then play the position on for a few more moves.
async function found(success) {
  settleReview();
  if (!account.me.email || path.length >= DEEPER * 2) return reveal(success);
  const turn = ++token, from = asked;
  clearFx();
  celebrate(success.uci);
  $('feedback').replaceChildren(el('p', success.text, 'good'));
  $('actions').replaceChildren();
  renderQueue();
  let next = null;
  try {
    if (!helper || helper.dead) helper = new Engine();
    [next] = await Promise.all([playOn(helper, from, success.uci), new Promise(done => setTimeout(done, 2000))]);
  } catch (err) { console.warn(err); }
  if (turn !== token) return;
  if (!next) return reveal({ ...success, shown: true });
  path.push(success.uci, next.reply);
  asked = next;
  $('context').replaceChildren();
  $('prompt').textContent = t('deeper', { n: path.length / 2, total: DEEPER, san: next.replySan });
  ask();
  clearFx();
  showPuzzle();
  landing(next.prev[1]);
}

function ask() { setActions([t('hint'), hint], [t('show'), () => { failed = true; reveal(null); }]); }

function reveal(success) {
  const p = asked;
  settleReview();
  $('panel').classList.add('solved'); // hides the question
  token++;
  later(0, () => {});
  if (!success?.shown) clearFx();
  if (success) { if (!success.shown) celebrate(success.uci); }
  else {
    // Back to the position, then play the answer. Either way the right move stays on the board.
    board({ fen: p.fen, lastMove: p.prev ?? undefined, turnColor: p.color === 'w' ? 'white' : 'black', check: new Chess(p.fen).inCheck(), movable: { color: undefined }, ...PLAIN });
    later(MOVE_MS + 100, () => { showMove(p.fen, p.bestPv[0], 'right'); landing(p.bestPv[0].slice(2, 4)); });
  }

  const nodes = [el('p', success ? success.text : t('bestWas', { san: p.bestSan, score: formatEval(p.bestScore, p.color) }), success ? 'good' : 'verdict')];
  const shown = [...path, success ? success.uci : p.bestPv[0]];
  // Worth its own row only if it strayed from the engine's line, which follows anyway.
  if (path.length && shown.some((uci, i) => uci !== current.bestPv[i])) nodes.push(line(t('fullLine'), lineMoves(current.fen, shown)));
  nodes.push(...lines(current));
  const from = siteOf(current.game.url);
  const link = Object.assign(el('a', t('openGame', { site: from.label })),
    { href: from.link(current.game.url, { username: user, color: current.color, ply: current.ply }), target: '_blank', rel: 'noopener' });
  const wrap = el('p', ''); wrap.append(link); nodes.push(wrap);
  $('feedback').replaceChildren(...nodes);
  setActions(fromShelf ? round.length ? [t('next'), nextBowl, true] : [t('toShelf'), openShelf, true] : [t('next'), nextPuzzle, true]);
  renderQueue();
}

// The blunder explained: what was best, what else worked, and what happened.
function lines(p) {
  const nodes = [line(t('best', { san: p.bestSan, ...describe(p.bestScore) }), lineMoves(p.fen, p.bestPv))];
  if (p.alternatives.length) nodes.push(line(t('also'), p.alternatives.map((a, i) =>
    ({ ...lineMoves(p.fen, [p.good[i + 1]])[0], note: ` (${formatEval(a.score, p.color)})` }))));
  nodes.push(line(t('played', { san: p.playedSan, ...describe(p.playedScore) }), lineMoves(p.fen, [p.played, ...p.replyPv], 9)));
  if (p.tags.length) nodes.push(el('p', t('inGame', { tags: p.tags.map(tag => t(tag)).join(', ') })));
  return nodes;
}

function celebrate(uci) {
  showMove(asked.fen, uci, 'right');
  const { color } = current;
  later(slideTime(), () => {
    settle($('board'), uci.slice(2, 4));
    ripple($('fx'), uci.slice(2, 4), 'right', color);
    mark($('fx'), uci.slice(2, 4), 'right', color);
  });
}

// ---------- patterns ----------

function renderStats() {
  const all = puzzles();
  const sum = k => results.reduce((n, r) => n + phases.reduce((m, phase) => m + r.phases[phase][k], 0), 0);
  const rows = phases.map(k => [t(k), results.reduce((n, r) => n + r.phases[k].moves, 0), all.filter(p => p.phase === k).length]);
  if (sum('timed')) {
    rows.push([t('lowClock'), sum('low'), all.filter(p => p.low).length]);
    rows.push([t('moreClock'), sum('timed') - sum('low'), all.filter(p => p.clock !== null && !p.low).length]);
  }
  const table = document.createElement('table');
  const add = (cells, tag) => { const tr = document.createElement('tr'); tr.append(...cells.map(c => el(tag, String(c)))); table.append(tr); };
  add(['', t('yourMoves'), t('blunders'), t('per100')], 'th');
  for (const [label, moves, n] of rows) add([label, moves, n, moves ? (100 * n / moves).toFixed(1) : '–'], 'td');
  $('stats').replaceChildren(el('summary', t('statsTitle')), table,
    el('p', t('statsNote', { n: CONFIG.skipMoves })));
  $('stats').hidden = false;
}

// ---------- the shelf ----------

async function openShelf() {
  // A practice session goes on behind the shelf, until a bowl is opened.
  const practising = document.body.className === 'play' && !fromShelf;
  $('to-board').hidden = !practising;
  if (!practising) {
    token++;
    later(0, () => {});
    clearFx();
    current = null;
  }
  $('shelf-note').textContent = '';
  $('gone').hidden = true;
  $('bowls').replaceChildren();
  $('sieve').hidden = true;
  const arrive = () => { show('shelf'); scrollTo(0, 0); };
  if (walked || fromShelf) arrive(); else walk(arrive);
  walked = true;
  try {
    await account.save(); // anything a lost connection left behind
    bowls = (await account.loadBlunders()).filter(b => !leaving.has(b.puzzle.id));
    listPlayers();
    fillShelf();
  } catch (err) { $('shelf-note').textContent = t('shelfFailed', { error: err.message }); }
}

// Bowls can come from any chess account someone has looked up, so they can pick one.
function listPlayers() {
  const chosen = $('shelf-player').value;
  const players = new Map(bowls.map(b => [b.account, `${playerOf(b)} (${siteOf(b.puzzle.game.url).label})`]));
  $('shelf-player').replaceChildren(new Option(t('allPlayers'), ''), ...[...players].map(([key, name]) => new Option(name, key)));
  $('shelf-player').value = players.has(chosen) ? chosen : '';
  $('shelf-player').hidden = players.size < 2;
  $('sieve').hidden = !bowls.length;
}

function fillShelf() {
  const phase = document.querySelector('[name=shelf-phase]:checked').value, who = $('shelf-player').value;
  shown = bowls.filter(b => (phase === 'all' || b.puzzle.phase === phase) && (!who || b.account === who));
  renderShelf($('bowls'), shown, openBowl, removeBowl);
  $('shelf-note').textContent = shown.length ? '' : t(bowls.length ? 'shelfNone' : 'shelfEmpty');
  $('clear').hidden = $('review').hidden = !shown.length;
}

// Clears the bowls that are on show, so the filters also choose what goes.
async function clearShelf() {
  const gone = new Set(shown);
  $('gone').hidden = true;
  $('clearing').close();
  $('clear').disabled = $('review').disabled = true;
  try {
    await account.remove(shown);
    for (const { puzzle } of gone) delete reviews[puzzle.id]; // a practice session may still be going on
    await sweep($('bowls'));
    bowls = bowls.filter(b => !gone.has(b));
    document.querySelector('[name=shelf-phase][value=all]').checked = true;
    $('shelf-player').value = '';
    listPlayers();
    fillShelf();
    if (!bowls.length) fallenLeaves($('bowls'));
  } catch (err) { $('shelf-note').textContent = t('clearFailed', { error: err.message }); }
  $('clear').disabled = $('review').disabled = false;
}

// Takes one bowl off the shelf at once, and offers to bring it back for a while.
let goneTimer = 0;
async function removeBowl(item, slot, event) {
  const { id } = item.puzzle, review = reviews[id];
  const redraw = () => closeRanks($('bowls'), () => { listPlayers(); fillShelf(); });
  const putBack = () => {
    leaving.delete(id);
    if (review) reviews[id] = review;
    if (!bowls.some(b => b.puzzle.id === id)) bowls.push(item);
    redraw();
  };
  leaving.add(id);
  bowls = bowls.filter(b => b !== item);
  shown = shown.filter(b => b !== item);
  delete reviews[id]; // a practice session may still be going on
  let back = false;
  const removed = account.remove([item]).then(() => true, err => {
    $('gone').hidden = true;
    $('shelf-note').textContent = t('clearFailed', { error: err.message });
    return false;
  });
  $('shelf-note').textContent = '';
  $('gone').hidden = false;
  if (!event.detail) $('undo').focus(); // pressed with the keyboard, and the button is about to go
  clearTimeout(goneTimer);
  goneTimer = setTimeout(() => { $('gone').hidden = true; }, 10_000);
  $('undo').onclick = async () => {
    back = true;
    $('gone').hidden = true;
    if (!await removed) return;
    try { await account.save(item); } catch { $('shelf-note').textContent = t('saveFailed'); } // it is tried again later
    putBack();
  };
  await runAway(slot);
  if (!await removed) {
    const why = $('shelf-note').textContent;
    putBack();
    $('shelf-note').textContent = why;
    return;
  }
  leaving.delete(id);
  if (back) return;
  redraw();
  if (!bowls.length) fallenLeaves($('bowls'));
}

// Goes through the bowls on show: what is due first, then whatever was practised longest ago.
async function reviewShelf() {
  const now = Date.now(), due = b => b.review.due <= now;
  const list = [...shown].sort((a, b) => due(b) - due(a) || (due(a) ? a.review.due - b.review.due : a.practised - b.practised));
  const first = [...$('bowls').children].find(b => b.dataset.id === list[0].puzzle.id).querySelector('svg');
  const place = first.getBoundingClientRect();
  $('review').disabled = true;
  first.style.visibility = 'hidden';
  await serve(list[0].puzzle.id, place, () => takeDown(list));
  $('review').disabled = false;
}

const openBowl = item => takeDown([item]);

function takeDown(items) {
  $('gone').hidden = true;
  session++;
  fromShelf = true;
  scanning = false;
  results = []; older = []; partial = new Map(); seen = new Set(); reviews = {};
  round = [...items];
  $('stats').hidden = $('bar').hidden = true;
  setStatus('');
  show('play');
  scrollTo(0, 0);
  nextBowl();
}

function nextBowl() {
  const { account: owner, puzzle, review } = round.shift();
  token++;
  later(0, () => {});
  clearFx();
  reviews[puzzle.id] = review;
  player = owner;
  user = (puzzle.color === 'w' ? puzzle.game.white : puzzle.game.black).toLowerCase();
  $('panel').classList.remove('solved');
  load(puzzle);
}

// ---------- signing in ----------

const note = text => { $('account-note').textContent = text; };

function renderAccount() {
  const { email } = account.me;
  $('me').hidden = false;
  $('me').lastElementChild.textContent = t(email ? 'shelf' : 'signIn');
  $('me').setAttribute('aria-label', $('me').textContent);
  $('to-shelf').hidden = !email;
  $('signed-out').hidden = !!email || !account.configured;
  for (const o of document.querySelectorAll('option[data-account]')) {
    o.textContent = (o.dataset.t ? t(o.dataset.t, { n: o.dataset.n }) : o.value) + (email ? '' : ` · ${t('signIn')}`);
  }
}

// Without an account, a choice that needs it goes back to the nearest free one.
const FREE = { count: '50', age: '90' };
function unlock(id) {
  if (account.me.email || !('account' in $(id).selectedOptions[0].dataset)) return true;
  $(id).value = FREE[id];
  return false;
}

function openAccount(message = '') {
  note(message);
  $('email-form').hidden = false;
  $('code-form').hidden = true;
  $('account').showModal();
}

async function signedIn() {
  renderAccount();
  if (!account.me.email) return;
  await bringAlong().catch(err => console.warn(err)); // tried again next time
}

// Blunders practised before accounts existed were kept in the browser. They move to the shelf once.
async function bringAlong() {
  const keys = Object.keys(localStorage), old = keys.filter(k => k.startsWith('bt:reviews:'));
  const items = old.flatMap(key => {
    const owner = key.slice('bt:reviews:'.length), kept = store.get(key, {});
    const puzzles = keys.filter(k => k.startsWith(`bt:game:${owner}:`)).flatMap(k => store.get(k)?.puzzles ?? []);
    return puzzles.filter(p => kept[p.id]).map(p => {
      const { box, due, tries, wins } = kept[p.id];
      const practised = Math.min(Date.now(), due - (box ? INTERVALS[box - 1] : 1) * DAY);
      return { account: owner, puzzle: p, review: { box, due, tries, wins }, practised };
    });
  });
  if (items.length) await account.save(...items);
  for (const key of old) localStorage.removeItem(key);
}

async function leave() {
  session++;
  await account.signOut();
  bowls = [];
  for (const k of Object.keys(localStorage)) if (k.startsWith('bt:game:')) localStorage.removeItem(k);
  $('account').close();
  $('bowls').replaceChildren();
  Object.keys(FREE).forEach(unlock);
  renderAccount();
  show('home');
}

// Runs one step of signing in, with its button off meanwhile.
async function step(trigger, action) {
  note('');
  trigger.disabled = true;
  try { await action(); } catch (err) { note(t('signInFailed', { error: err.message })); }
  trigger.disabled = false;
}

$('sieve').onchange = fillShelf;
$('clear').onclick = () => {
  $('clear-count').textContent = t('clearCount', { n: shown.length, total: bowls.length });
  $('clearing').showModal();
};
$('review').onclick = reviewShelf;
$('clear-yes').onclick = clearShelf;
$('clear-no').onclick = () => $('clearing').close();
$('to-shelf').onclick = openShelf;
$('to-board').onclick = () => { show('play'); ground?.redrawAll(); };
$('me').onclick = () => account.me.email ? openShelf() : openAccount();
$('account-close').onclick = () => $('account').close();
$('account').onclick = e => { if (e.target === $('account')) $('account').close(); };
$('leave').onclick = leave;
$('google').onclick = () => step($('google'), account.withGoogle);
$('email-form').onsubmit = e => {
  e.preventDefault();
  const email = $('email').value.trim();
  step(e.submitter, async () => {
    await account.sendEmail(email);
    $('sent').textContent = t('sent', { email });
    $('code').value = '';
    $('email-form').hidden = true;
    $('code-form').hidden = false;
  });
};
$('code-form').onsubmit = e => {
  e.preventDefault();
  step(e.submitter, async () => {
    await account.enterCode($('email').value.trim(), $('code').value.replace(/\s/g, ''));
    await signedIn();
    if (account.me.email) $('account').close();
  });
};
for (const id of Object.keys(FREE)) $(id).addEventListener('change', () => { if (!unlock(id)) openAccount(); });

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
  return { score: formatEval(score, current.color), side: t({ 1: 'sideWin', 0: 'sideEqual', [-1]: 'sideLose' }[outcome(score)]) };
}

// ---------- start screen ----------

translatePage();
for (const [code, [name, flag]] of Object.entries(LANGUAGES)) {
  const b = button(name, () => {
    setLanguage(code);
    renderAccount();
    showLanguage();
    showSite();
    $('error').hidden = true;
    $('langs').hidePopover();
  });
  b.lang = b.value = code;
  b.insertAdjacentHTML('afterbegin', `<svg viewBox="0 0 24 16" width="24" height="16" aria-hidden="true">${flag}</svg>`);
  $('langs').append(b);
}
function showLanguage() { for (const b of $('langs').children) b.setAttribute('aria-pressed', b.value === lang); }
showLanguage();

const saved = store.get(SETTINGS, {});
// One remembered name per site. Earlier versions only knew chess.com.
const names = saved.names ?? { chesscom: saved.username ?? store.get('bt:settings', {}).username };
const site = () => document.querySelector('[name=site]:checked').value;
function showSite() {
  $('username').value = names[site()] ?? '';
  $('username').placeholder = t('username', { site: SITES[site()].label });
  $('username').setAttribute('aria-label', $('username').placeholder);
}
$('site').addEventListener('change', () => { $('error').hidden = true; showSite(); });
if (SITES[saved.site]) document.querySelector(`[name=site][value=${saved.site}]`).checked = true;
showSite();
for (const k of ['count', 'timeClass', 'age', 'phase']) if (saved[k] !== undefined) $(k).value = saved[k];

renderAccount();
const accountReady = account.restore()
  .catch(err => openAccount(err.message ? t('restoreFailed', { error: err.message }) : t('linkFailed')))
  .then(signedIn)
  .then(() => Object.keys(FREE).forEach(unlock));
