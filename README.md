# Blunder Trainer

Quizzes you on the blunders from your own Chess.com and Lichess games.

Run: double-click `start.command`, or `./start.command`, then open http://localhost:8321.
Needs Python 3 and a modern browser, nothing to install.

- `sites.js`: fetches games from Chess.com and Lichess.
- `analysis.js`: finds blunders. Thresholds and search effort are in `CONFIG` at the top; bump `version` after changing them to re-analyse saved games.
- `engine.js`: runs Stockfish 19 lite (WebAssembly) in web workers.
- `app.js`: the quiz, review schedule and statistics.
- `effects.js`: the board's ripples and piece movements, drawn over chessground.
- `serve.py`: static file server, plus a fallback relay to chess.com's public API.

The start screen defaults to the 25 newest blitz games that are at least 7 days old; the cog changes that. The background is `landing.webp`, made from `landing.jpeg` with `cwebp -q 80 -resize 2400 0`.

Analysis and review progress are saved in the browser's localStorage, per browser and per port.

## Putting it online

Upload the folder to any static host over HTTPS; there is nothing to build. `serve.py`, `start.command`, `README.md` and `landing.jpeg` can be left out. Without `serve.py` there is no relay, so Chess.com games only load if Chess.com accepts requests from the visitor's browser. Lichess needs no relay.

Third-party code in `vendor/`: Stockfish.js and chessground (GPL-3.0), chess.js (BSD-2-Clause). The site icons are from Simple Icons (CC0); the logos belong to Chess.com and Lichess.
