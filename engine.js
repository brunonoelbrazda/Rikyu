// Thin UCI wrapper around the Stockfish WASM worker.
const ENGINE_URL = new URL('./vendor/stockfish/stockfish-19-lite-single.js', import.meta.url);

export class Engine {
  constructor() {
    this.worker = new Worker(ENGINE_URL);
    this.onLine = null;
    this.fail = null;
    this.queue = Promise.resolve();
    this.worker.onmessage = e => this.onLine?.(String(e.data));
    this.worker.onerror = e => {
      this.dead = new Error('Stockfish failed: ' + (e.message || 'could not load the engine'));
      this.fail?.(this.dead);
    };
    this.ready = this.run('uci', l => l === 'uciok');
    this.ready.catch(() => {}); // surfaced by the first search
  }

  // Commands are serialised, so callers can never interleave two searches.
  run(cmds, isDone, onLine, timeout = 60000) {
    const job = () => new Promise((resolve, reject) => {
      if (this.dead) return reject(this.dead);
      const finish = (fn, v) => { clearTimeout(timer); this.onLine = this.fail = null; fn(v); };
      const timer = setTimeout(() => {
        this.dead = new Error('Stockfish timed out');
        this.worker.terminate();
        finish(reject, this.dead);
      }, timeout);
      this.fail = err => finish(reject, err);
      this.onLine = line => { onLine?.(line); if (isDone(line)) finish(resolve, line); };
      for (const c of [].concat(cmds)) this.worker.postMessage(c);
    });
    const result = this.queue.then(job);
    this.queue = result.catch(() => {});
    return result;
  }

  newGame() { return this.run(['ucinewgame', 'isready'], l => l === 'readyok'); }

  // Returns lines best-first: [{cp, mate, pv: ['e2e4', ...]}], from the side to move's view.
  async search(fen, { nodes, multipv = 1 }) {
    const lines = [];
    await this.run(
      [`setoption name MultiPV value ${multipv}`, `position fen ${fen}`, `go nodes ${nodes}`],
      l => l.startsWith('bestmove'),
      l => {
        const m = l.match(/ multipv (\d+) .*?score (cp|mate) (-?\d+)(?! (?:lower|upper)bound).* pv (.+)$/);
        if (!m || / (lower|upper)bound /.test(l)) return;
        lines[m[1] - 1] = {
          cp: m[2] === 'cp' ? +m[3] : null,
          mate: m[2] === 'mate' ? +m[3] : null,
          pv: m[4].trim().split(' '),
        };
      });
    if (!lines[0]) throw new Error('Stockfish returned no evaluation for ' + fen);
    return lines.filter(Boolean);
  }

  quit() { this.worker.terminate(); }
}
