// Where games come from. Both sites return games in the shape analysis.js expects
// (chess.com's own format): newest first, at least `minDays` old.

import { t } from './i18n.js';

function check(response, site, username) {
  if (response.status === 404) throw new Error(t('noPlayer', { site, name: username }));
  if (response.status === 429) throw new Error(t('rateLimit', { site }));
  if (!response.ok) throw new Error(t('siteError', { site, status: response.status }));
  return response;
}

const offline = site => () => { throw new Error(t('offline', { site })); };

const chesscom = {
  label: 'Chess.com',
  accountKey: name => name.toLowerCase(),
  link: (url, { username, ply }) => `${url}?${new URLSearchParams({ username, move: ply })}`,

  // Months are fetched one at a time: chess.com refuses parallel requests.
  async fetchGames(username, { count, timeClass, minDays }) {
    const get = async url => {
      // Cloudflare sometimes refuses browsers. serve.py or api/chesscom.mjs then fetches it for us.
      // A host without either answers with an HTML page, which must not pass for "no such player".
      const relay = async () => {
        const r = await fetch(url.replace('https://api.chess.com', './chesscom'));
        return r.headers.get('content-type')?.includes('json') ? r : Promise.reject();
      };
      const response = await fetch(url).then(r => r.status === 403 ? Promise.reject() : r).catch(relay).catch(offline('Chess.com'));
      return check(response, 'Chess.com', username).json();
    };
    const { archives } = await get(`https://api.chess.com/pub/player/${encodeURIComponent(username.toLowerCase())}/games/archives`);
    const newest = Date.now() / 1000 - minDays * 86400;
    const games = [];
    for (const url of archives.reverse()) {
      const [year, monthNumber] = url.split('/').slice(-2);
      if (Date.UTC(year, monthNumber - 1) / 1000 > newest) continue; // the whole month is too recent
      const month = (await get(url)).games
        .filter(g => g.rules === 'chess' && g.pgn && g.end_time <= newest && (timeClass === 'all' || g.time_class === timeClass))
        .sort((a, b) => b.end_time - a.end_time);
      games.push(...month);
      if (games.length >= count) break;
    }
    return games.slice(0, count);
  },
};

const LICHESS_SPEEDS = {
  bullet: 'ultraBullet,bullet', blitz: 'blitz', rapid: 'rapid,classical', daily: 'correspondence',
  all: 'ultraBullet,bullet,blitz,rapid,classical,correspondence',
};

const lichess = {
  label: 'Lichess',
  accountKey: name => 'lichess/' + name.toLowerCase(), // keeps the same name on both sites apart
  link: (url, { color, ply }) => `${url}/${color === 'w' ? 'white' : 'black'}#${ply}`,

  async fetchGames(username, { count, timeClass, minDays }) {
    const query = new URLSearchParams({
      max: count, until: Date.now() - minDays * 86_400_000, perfType: LICHESS_SPEEDS[timeClass],
      pgnInJson: true, clocks: true, evals: false, opening: false,
    });
    const response = await fetch(`https://lichess.org/api/games/user/${encodeURIComponent(username)}?${query}`,
      { headers: { Accept: 'application/x-ndjson' } }).catch(offline('Lichess'));
    const text = await check(response, 'Lichess', username).text();
    const player = p => ({ username: p.user?.name ?? (p.aiLevel ? `Stockfish level ${p.aiLevel}` : 'Anonymous'), rating: p.rating ?? '?' });
    return text.split('\n').filter(Boolean).map(line => JSON.parse(line))
      .filter(g => g.variant === 'standard' && g.pgn)
      .map(g => ({
        uuid: g.id, url: `https://lichess.org/${g.id}`, pgn: g.pgn, end_time: g.lastMoveAt / 1000,
        time_class: g.speed, time_control: g.clock ? `${g.clock.initial}+${g.clock.increment}` : '-',
        white: player(g.players.white), black: player(g.players.black),
      }));
  },
};

export const SITES = { chesscom, lichess };
export const siteOf = url => new URL(url).hostname === 'lichess.org' ? lichess : chesscom;
