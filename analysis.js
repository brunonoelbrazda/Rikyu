// Finds blunders in a game. No DOM access in here.
import { Chess } from './vendor/chess.js';

export const CONFIG = {
  version: 3,          // bump to invalidate saved analysis
  skipMoves: 5,        // opening moves that are not analysed
  openingMoves: 15,    // the opening is moves 1 to 15
  endgamePieces: 6,    // from this many queens, rooks, bishops and knights in total, it is an endgame
  // Three looks, each at fewer positions: every position, then possible mistakes, then likely blunders.
  glanceNodes: 10_000,
  glanceDrop: 8,       // win-% lost to deserve a second look
  scanNodes: 100_000,
  scanDrop: 14,        // win-% lost to deserve the careful look
  checkNodes: 1_000_000,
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

// What to answer in `fen`: the best move and line, and every move that is about as good.
export async function findAnswers(engine, fen) {
  const best = await engine.search(fen, { nodes: CONFIG.checkNodes, multipv: 3 });
  const bestWin = winPct(best[0]);
  const san = l => new Chess(fen).move(toMove(l.pv[0])).san;
  const good = best.filter(l => bestWin - winPct(l) <= CONFIG.okLoss);
  return {
    bestSan: san(best[0]), bestWin, bestScore: scoreOf(best[0]), bestPv: best[0].pv.slice(0, 8),
    good: good.map(l => l.pv[0]),
    alternatives: good.slice(1).map(l => ({ san: san(l), score: scoreOf(l) })),
  };
}

// The next question after answering `asked` with `uci`: the engine's reply, and what to play then.
// Null when the game is over.
export async function playOn(engine, asked, uci) {
  const chess = new Chess(asked.fen);
  chess.move(toMove(uci));
  if (terminalPct(chess) !== null) return null;
  const reply = (uci === asked.bestPv[0] && asked.bestPv[1]) || (await engine.search(chess.fen(), { nodes: CONFIG.checkNodes }))[0].pv[0];
  const { san } = chess.move(toMove(reply));
  if (terminalPct(chess) !== null) return null;
  return { fen: chess.fen(), color: asked.color, prev: [reply.slice(0, 2), reply.slice(2, 4)], reply, replySan: san, ...await findAnswers(engine, chess.fen()) };
}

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

export const PHASES = ['opening', 'middlegame', 'endgame'];

// The phase each move is played in. Once an endgame, always an endgame, even after a promotion.
function phasesOf(moves) {
  let endgame = false;
  return moves.map((m, i) => {
    if (i < CONFIG.openingMoves * 2) return 'opening';
    endgame ||= (m.before.split(' ')[0].match(/[nbrq]/gi) || []).length <= CONFIG.endgamePieces;
    return endgame ? 'endgame' : 'middlegame';
  });
}

// Could a swing between these win-% values change the likely result? Generous, as they come from quick looks.
const mayMatter = (before, after) => before > 22 && after < 78;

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

// Analyses the given phases of a game. `onPuzzle` is called as soon as each blunder is
// confirmed, before the game is finished.
export async function analyseGame(engine, game, username, phases = PHASES, onPuzzle) {
  const chess = new Chess();
  chess.loadPgn(game.pgn);
  const moves = chess.history({ verbose: true });
  const me = game.white.username.toLowerCase() === username.toLowerCase() ? 'w' : 'b';
  const clockAt = clocks(game.pgn, game.time_control);
  const phaseAt = phasesOf(moves);
  const result = { v: CONFIG.version, phases: {}, puzzles: [] };
  for (const phase of phases) result.phases[phase] = { moves: 0, timed: 0, low: 0 };

  await engine.newGame();

  // My win-% in position i (before move i), looked up once per search effort.
  const seen = new Map();
  const myWin = async (i, nodes) => {
    const key = `${i}:${nodes}`;
    if (!seen.has(key)) {
      const fen = i < moves.length ? moves[i].before : moves[i - 1].after;
      const pct = terminalPct(new Chess(fen)) ?? winPct((await engine.search(fen, { nodes }))[0]);
      seen.set(key, fen.split(' ')[1] === me ? pct : 100 - pct);
    }
    return seen.get(key);
  };

  // Last move to first, so the engine's memory already knows what is coming when we
  // reach the move that caused it.
  for (let i = moves.length - 1; i >= CONFIG.skipMoves * 2; i--) {
    const m = moves[i], phase = phaseAt[i], count = result.phases[phase];
    if (m.color !== me || !count) continue;
    const time = clockAt?.(i) ?? {};
    count.moves++;
    if (time.clock !== undefined) { count.timed++; if (time.low) count.low++; }

    const suspicious = async (nodes, drop) => {
      const after = await myWin(i + 1, nodes), before = await myWin(i, nodes);
      return before - after >= drop && mayMatter(before, after);
    };
    if (!await suspicious(CONFIG.glanceNodes, CONFIG.glanceDrop)) continue;
    if (!await suspicious(CONFIG.scanNodes, CONFIG.scanDrop)) continue;

    // Careful look: confirm with a deeper search, and find every acceptable answer.
    const played = m.from + m.to + (m.promotion || '');
    const answers = await findAnswers(engine, m.before);
    const after = await judgeMove(engine, m.before, played);
    if (answers.bestPv[0] === played || answers.bestWin - after.win < CONFIG.blunderDrop) continue;

    const bestMove = new Chess(m.before).move(toMove(answers.bestPv[0]));
    const reply = after.reply && new Chess(m.after).move(toMove(after.reply.pv[0]));
    const tags = [];
    if (answers.bestScore.mate > 0) tags.push('missed mate');
    else if (bestMove.captured) tags.push('missed capture');
    if (after.reply?.mate > 0) tags.push('allowed mate');
    else if (reply?.captured) tags.push('allowed capture');
    if (time.low) tags.push('low on time');
    else if (time.spent !== undefined && time.spent < 3) tags.push('played fast');

    const puzzle = {
      id: `${game.uuid}:${i}`,
      ply: i + 1,
      fen: m.before,
      prevFen: i ? moves[i - 1].before : null,
      prev: i ? [moves[i - 1].from, moves[i - 1].to] : null,
      color: me, phase, tags,
      clock: time.clock ?? null, spent: time.spent ?? null, low: !!time.low,
      played, playedSan: m.san, playedWin: after.win, playedScore: after.score, replyPv: after.reply?.pv.slice(0, 8) ?? [],
      ...answers,
      drop: answers.bestWin - after.win,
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
