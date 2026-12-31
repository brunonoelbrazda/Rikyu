// Signing in, and the blunders Pro members keep. No other file talks to Supabase.
import { SUPABASE_KEY, SUPABASE_URL } from './config.js';

const SESSION = 'bt:auth'; // where the browser remembers who is signed in
const PAGE = 500;

export const configured = !!SUPABASE_URL;
export const me = { email: '', pro: false };

let client = null, connecting = null;

// The library is only loaded for people who sign in.
function connect() {
  return connecting ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = new URL('./vendor/supabase.js', import.meta.url);
    script.onload = () => {
      client = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { flowType: 'pkce', storageKey: SESSION } });
      resolve(client);
    };
    script.onerror = () => { connecting = null; script.remove(); reject(new Error('Supabase could not be loaded.')); };
    document.head.append(script);
  });
}

const checked = ({ data, error }) => { if (error) throw error; return data; };

async function refresh() {
  const { session } = checked(await client.auth.getSession());
  me.email = session?.user.email ?? '';
  me.pro = false;
  if (!session) return;
  const profile = checked(await client.from('profiles').select('pro_until').maybeSingle());
  me.pro = new Date(profile?.pro_until ?? 0) > new Date();
}

// Picks up an earlier session, or the return from Google or an emailed link.
export async function restore() {
  if (!configured) return;
  const query = new URLSearchParams(location.search);
  const failure = query.get('error_description');
  if (failure) {
    history.replaceState(null, '', location.pathname);
    throw new Error(failure);
  }
  const returning = query.has('code');
  if (!returning && !localStorage.getItem(SESSION)) return;
  await connect();
  await refresh();
  // The link was opened in another browser, was used before, or has expired.
  if (returning && !me.email) {
    history.replaceState(null, '', location.pathname);
    throw new Error('');
  }
}

const here = () => location.origin + location.pathname;

export async function withGoogle() {
  await connect();
  checked(await client.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: here() } }));
}
export async function sendEmail(email) {
  await connect();
  checked(await client.auth.signInWithOtp({ email, options: { emailRedirectTo: here() } }));
}
export async function enterCode(email, token) {
  checked(await client.auth.verifyOtp({ email, token, type: 'email' }));
  await refresh();
}
export async function signOut() {
  await client.auth.signOut({ scope: 'local' });
  me.email = ''; me.pro = false;
}

// ---------- saved blunders ----------

// Supabase caps the size of one answer, so long lists arrive in parts.
async function all(query) {
  const rows = [];
  for (;;) {
    const part = checked(await query().order('practised_at', { ascending: false }).order('id').range(rows.length, rows.length + PAGE - 1));
    rows.push(...part);
    if (part.length < PAGE) return rows;
  }
}

const review = r => ({ box: r.box, due: Date.parse(r.due), tries: r.tries, wins: r.wins });

// The review schedule for one chess player, and the positions that are due now.
export async function loadReviews(account) {
  const mine = columns => client.from('blunders').select(columns).eq('account', account);
  const [rows, due] = await Promise.all([
    all(() => mine('id,box,due,tries,wins')),
    all(() => mine('puzzle').lte('due', new Date().toISOString())),
  ]);
  return { reviews: Object.fromEntries(rows.map(r => [r.id, review(r)])), due: due.map(r => r.puzzle) };
}

// Everything on the shelf, newest first.
export async function loadBlunders() {
  const rows = await all(() => client.from('blunders').select('account,puzzle,box,due,tries,wins,practised_at'));
  return rows.map(r => ({ account: r.account, puzzle: r.puzzle, review: review(r), practised: Date.parse(r.practised_at) }));
}

const unsaved = new Map(); // kept until the database has them, so a lost connection loses nothing

export async function save(...items) {
  for (const item of items) unsaved.set(item.puzzle.id, item);
  const batch = [...unsaved.values()];
  for (let i = 0; i < batch.length; i += PAGE) {
    const part = batch.slice(i, i + PAGE);
    checked(await client.from('blunders').upsert(part.map(({ account, puzzle, review: r, practised }) => ({
      id: puzzle.id, account, puzzle, box: r.box, due: new Date(r.due).toISOString(), tries: r.tries, wins: r.wins,
      practised_at: new Date(practised).toISOString(),
    })), { onConflict: 'user_id,id' }));
    for (const item of part) if (unsaved.get(item.puzzle.id) === item) unsaved.delete(item.puzzle.id);
  }
}
