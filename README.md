# Blunder Trainer

Quizzes you on the blunders from your own Chess.com and Lichess games.

Run: double-click `start.command`, or `./start.command`, then open http://localhost:8321.
Needs Python 3 and a modern browser, nothing to install.

- `sites.js`: fetches games from Chess.com and Lichess.
- `analysis.js`: finds blunders. Thresholds and search effort are in `CONFIG` at the top; bump `version` after changing them to re-analyse saved games.
- `engine.js`: runs Stockfish 19 lite (WebAssembly) in web workers.
- `app.js`: the quiz, review schedule and statistics.
- `effects.js`: the board's ripples, piece movements and the brushed marks for right and wrong moves, drawn over chessground, and the broom that clears the shelf.
- `roji.js`: the walk along the garden path to the tea house, on the way to the shelf.
- `chawan.js`: the bowl that is served and turned when a review of the shelf starts.
- `tanuki.js`: what a bowl turns into when it is removed from the shelf.
- `recap.js`: the clock and evaluation bar that replay the blunder.
- `i18n.js`: all text on the site, in English, Spanish, German, Hindi, Russian and Italian.
- `account.js`: signing in and saved blunders, through the Supabase project in `config.js`. `supabase/schema.sql` creates its tables and access rules.
- `shelf.js`: the shelf of tea bowls, one for every blunder someone with an account practised.
- `serve.py`: static file server, plus a fallback relay to chess.com's public API.

The start screen defaults to the 25 newest games that are at least 7 days old; the cog changes that, and can narrow practice to one part of the game. The opening is moves 1 to 15 (the first 5 are never analysed), the endgame starts once 6 or fewer queens, rooks, bishops and knights are left in total, and the middlegame is everything between. The background is `landing.webp`, made from `landing.jpeg` with `cwebp -q 80 -resize 2400 0`.

Without an account nothing is kept but the settings. For people with a free account, practised blunders and their review schedule are saved in Supabase, and finished analysis in the browser's localStorage. They also play each blunder two moves deeper: after the right move the engine answers, and the next move has to be found too.

## Putting it online

On Vercel, run `vercel deploy --prod`; there is nothing to build. `api/chesscom.mjs` stands in for the relay in `serve.py`. Any other static host works too, but without a relay Chess.com games only load if Chess.com accepts requests from the visitor's browser. Lichess never needs one.

Third-party code in `vendor/`: Stockfish.js and chessground (GPL-3.0), chess.js (BSD-2-Clause), supabase-js (MIT). The site icons are from Simple Icons (CC0); the logos belong to Chess.com and Lichess.
