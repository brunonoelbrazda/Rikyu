// Finds blunders in a game. No DOM access in here.
import { Chess } from './vendor/chess.js';

export const CONFIG = {
  version: 2,          // bump to invalidate saved analysis
  scanNodes: 100_000,  // quick look at every position
  checkNodes: 1_000_000, // careful second look at suspected blunders
  scanDrop: 14,        // win-% lost to become a suspect
  blunderDrop: 20,     // win-% lost, after the careful look, to count as a blunder
  decided: 200,        // centipawns: beyond this the game counts as winning or losing, within it drawish
  okLoss: 5,           // a move losing no more than this is a correct answer
};

// Centipawns -> expected score in %, using Lichess's published curve. Raw centipawn
// swings overrate +9 -> +5 (still winning) versus 0 -> -4 (game lost).
export function winPct(line) {
  if (line.mate !== null) return line.mate > 0 ? 100 : 0;
  return 100 / (1 + Math.exp(-0.00368208 * line.cp));
}

// Usual notation: + is good for White, whoever is to move. `score` is from `color`'s view.
export function formatEval(score, color) {
  const sign = color === 'w' ? 1 : -1;
  if (score.mate !== null) return (score.mate * sign > 0 ? '+' : '−') + 'M' + Math.abs(score.mate);
  const pawns = (score.cp * sign / 100).toFixed(1);
  return +pawns === 0 ? '0.0' : pawns.replace('-', '−').replace(/^(?=\d)/, '+');
}

// 1 winning, 0 drawish, -1 losing, for whoever the score belongs to.
export function outcome(score) {
  const v = score.mate !== null ? score.mate * Infinity : score.cp;
  return v >= CONFIG.decided ? 1 : v <= -CONFIG.decided ? -1 : 0;
}

// Only these are worth practising: the right move led to a better result than the one played.
export const changedOutcome = p => outcome(p.playedScore) < outcome(p.bestScore);

const scoreOf = line => ({ cp: line.cp, mate: line.mate });

export function terminalPct(chess) { // from the side to move's view
  if (chess.isCheckmate()) return 0;
  if (chess.isStalemate() || chess.isInsufficientMaterial()) return 50;
  return null;
}

// Win-% and score for the player who moves `uci` in `fen`, plus the opponent's best reply line.
export async function judgeMove(engine, fen, uci, nodes = CONFIG.checkNodes) {
  const chess = new Chess(fen);
  chess.move(toMove(uci));
  const end = terminalPct(chess);
  // score null means checkmate, the only way a move ends the game with a win.
  if (end !== null) return { win: 100 - end, score: end === 50 ? { cp: 0, mate: null } : null, reply: null, fen: chess.fen() };
  const [line] = await engine.search(chess.fen(), { nodes });
  const score = { cp: line.cp === null ? null : -line.cp, mate: line.mate === null ? null : -line.mate };
  return { win: 100 - winPct(line), score, reply: line, fen: chess.fen() };
}

export const toMove = uci => ({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });

// The moves of an engine line, each with the position it is played in: [{number, san, uci, fen}].
export function lineMoves(fen, pv, max = 8) {
  const chess = new Chess(fen);
  const out = [];
  for (const uci of pv.slice(0, max)) {
    const before = chess.fen(), n = chess.moveNumber(), white = chess.turn() === 'w';
    let m;
    try { m = chess.move(toMove(uci)); } catch { break; }
    out.push({ number: white ? `${n}. ` : out.length ? '' : `${n}… `, san: m.san, uci, fen: before });
  }
  return out;
}

function phaseOf(fen) {
  const pieces = (fen.split(' ')[0].match(/[nbrq]/gi) || []).length;
  if (pieces <= 6) return 'endgame';
  return +fen.split(' ')[5] <= 10 ? 'opening' : 'middlegame';
}

function clocks(pgn, timeControl) {
  const tc = timeControl.match(/^(\d+)(?:\+(\d+))?$/);
  if (!tc) return null; // daily games
  const base = +tc[1], inc = +(tc[2] || 0);
  const left = [...pgn.matchAll(/%clk (\d+):(\d+):([\d.]+)/g)].map(m => m[1] * 3600 + m[2] * 60 + +m[3]);
  return ply => left[ply] === undefined ? {} : {
    // Clock the player saw when starting to think, and what the move cost.
    clock: ply < 2 ? base : left[ply - 2],
    spent: Math.max(0, (ply < 2 ? base : left[ply - 2]) + inc - left[ply]),
    low: (ply < 2 ? base : left[ply - 2]) < base * 0.15,
  };
}

// `onPuzzle` is called as soon as each blunder is confirmed, before the game is finished.
export async function analyseGame(engine, game, username, onPuzzle) {
  const chess = new Chess();
  chess.loadPgn(game.pgn);
  const moves = chess.history({ verbose: true });
  const me = game.white.username.toLowerCase() === username.toLowerCase() ? 'w' : 'b';
  const clockAt = clocks(game.pgn, game.time_control);
  const result = { v: CONFIG.version, moves: { opening: 0, middlegame: 0, endgame: 0, low: 0, timed: 0 }, puzzles: [] };
  if (!moves.length) return result;

  await engine.newGame();

  // Quick look: white's win-% in every position. Last to first, so the hash table already
  // knows what is coming when we reach the move that caused it.
  const fens = [moves[0].before, ...moves.map(m => m.after)];
  const white = [];
  for (let i = fens.length - 1; i >= 0; i--) {
    const end = terminalPct(new Chess(fens[i]));
    const pct = end ?? winPct((await engine.search(fens[i], { nodes: CONFIG.scanNodes }))[0]);
    white[i] = fens[i].split(' ')[1] === 'w' ? pct : 100 - pct;

    const m = moves[i];
    if (m?.color !== me) continue;
    const phase = phaseOf(m.before);
    const time = clockAt?.(i) ?? {};
    result.moves[phase]++;
    if (time.clock !== undefined) { result.moves.timed++; if (time.low) result.moves.low++; }

    const drop = me === 'w' ? white[i] - white[i + 1] : white[i + 1] - white[i];
    if (drop < CONFIG.scanDrop) continue;

    // Careful look: confirm with a deeper search, and find every acceptable answer.
    const played = m.from + m.to + (m.promotion || '');
    const best = await engine.search(m.before, { nodes: CONFIG.checkNodes, multipv: 3 });
    const bestWin = winPct(best[0]);
    const after = await judgeMove(engine, m.before, played);
    if (best[0].pv[0] === played || bestWin - after.win < CONFIG.blunderDrop) continue;

    const bestMove = new Chess(m.before).move(toMove(best[0].pv[0]));
    const reply = after.reply && new Chess(m.after).move(toMove(after.reply.pv[0]));
    const tags = [];
    if (best[0].mate > 0) tags.push('missed mate');
    else if (bestMove.captured) tags.push('missed capture');
    if (after.reply?.mate > 0) tags.push('allowed mate');
    else if (reply?.captured) tags.push('allowed capture');
    if (time.low) tags.push('low on time');
    else if (time.spent !== undefined && time.spent < 3) tags.push('played fast');

    const good = best.filter(l => bestWin - winPct(l) <= CONFIG.okLoss);
    const puzzle = {
      id: `${game.uuid}:${i}`,
      ply: i + 1,
      fen: m.before,
      prevFen: i ? moves[i - 1].before : null,
      prev: i ? [moves[i - 1].from, moves[i - 1].to] : null,
      color: me, phase, tags,
      clock: time.clock ?? null, spent: time.spent ?? null, low: !!time.low,
      played, playedSan: m.san, playedWin: after.win, playedScore: after.score, replyPv: after.reply?.pv.slice(0, 8) ?? [],
      bestSan: bestMove.san, bestWin, bestScore: scoreOf(best[0]), bestPv: best[0].pv.slice(0, 8),
      good: good.map(l => l.pv[0]),
      alternatives: good.slice(1).map(l => ({ san: new Chess(m.before).move(toMove(l.pv[0])).san, score: scoreOf(l) })),
      drop: bestWin - after.win,
      game: {
        url: game.url, end: game.end_time, timeClass: game.time_class,
        white: game.white.username, whiteElo: game.white.rating,
        black: game.black.username, blackElo: game.black.rating,
      },
    };
    result.puzzles.push(puzzle);
    onPuzzle?.(puzzle);
  }
  return result;
}
