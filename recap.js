// Replays the moment of the blunder: the clock runs for as long as you thought,
// then the evaluation tips from what it was to what your move made it.
import { formatEval } from './analysis.js';
import { still } from './effects.js';
import { t as text } from './i18n.js';

const START = 1000; // let the opponent's move land on the board first
const TICK = 900;
const PAUSE = 150;
const TIP = 1100;

const time = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const phase = (t, from, length) => Math.min(1, Math.max(0, (t - from) / length));
const ease = x => x < .5 ? 4 * x ** 3 : 1 - (2 - 2 * x) ** 3 / 2;
const inBar = pct => Math.min(97, Math.max(3, pct)); // both colours stay visible

// The slice of the dial, clockwise from 12, that covers `turn` of a full circle.
function slice(turn) {
  const a = Math.min(turn, .9999) * 2 * Math.PI;
  return `M20 23V9A14 14 0 ${a > Math.PI ? 1 : 0} 1 ${20 + 14 * Math.sin(a)} ${23 - 14 * Math.cos(a)}Z`;
}

export function recap(p) {
  // A mate score would give the answer away.
  const before = p.bestScore.mate === null ? formatEval(p.bestScore, p.color) : text('winning');
  const after = formatEval(p.playedScore, p.color);
  const forWhite = win => inBar(p.color === 'w' ? win : 100 - win);
  const from = forWhite(p.bestWin), to = forWhite(p.playedWin);
  const timed = p.clock !== null;
  const spent = timed ? p.spent.toFixed(p.spent < 10 ? 1 : 0) : '';

  const root = document.createElement('div');
  root.className = 'recap';
  root.setAttribute('role', 'img');
  root.setAttribute('aria-label', (timed ? text('hadLeft', { clock: time(p.clock), time: spent }) + ' ' : '') +
    text('evalWas', { before, after }));
  root.innerHTML = (timed ? `
    <div class="clock${p.low ? ' low' : ''}">
      <svg viewBox="0 0 40 40" width="52" height="52"><path class="case" d="M20 5V2M16.5 2h7"/><circle class="case" cx="20" cy="23" r="16"/>
        <path class="used"/><path class="hand" d="M20 23V10"/><circle class="pin" cx="20" cy="23" r="1.6"/></svg>
      <b></b><span></span>
    </div>` : '') + `
    <div class="tip"><span class="was"></span><div class="scale"><i></i><u></u></div><b></b></div>`;
  const $ = q => root.querySelector(q);
  if (timed) $('.clock span').textContent = text('onMove', { time: spent });
  $('.was').textContent = before;
  $('.scale u').style.left = `${from}%`;

  const numbers = p.bestScore.mate === null && p.playedScore.mate === null;
  function draw(t) {
    if (timed) {
      const x = phase(t, START, TICK);
      // Even an instant move leaves a visible sliver.
      const turn = Math.max(.012, Math.min(1, p.spent / Math.max(p.clock, .1))) * x;
      $('.clock b').textContent = time(Math.max(0, p.clock - p.spent * x));
      $('.used').setAttribute('d', slice(turn));
      $('.hand').setAttribute('transform', `rotate(${turn * 360} 20 23)`);
    }
    const x = ease(phase(t, START + (timed ? TICK + PAUSE : 0), TIP));
    $('.scale i').style.width = `${from + (to - from) * x}%`;
    $('.tip b').textContent = x === 1 ? after : numbers
      ? formatEval({ cp: p.bestScore.cp + (p.playedScore.cp - p.bestScore.cp) * x, mate: null }, p.color)
      : x < .5 ? before : after;
    $('.tip').classList.toggle('done', x === 1);
  }

  const end = START + TICK + PAUSE + TIP;
  if (still) draw(end);
  else {
    draw(0);
    let start;
    const frame = now => {
      start ??= now;
      draw(now - start);
      if (now - start < end && root.isConnected) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }
  return root;
}
